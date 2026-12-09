import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { isValidDeleteConfirmation } from '../_shared/deleteAccountConfirmation.ts'
import { corsPreflight, isAllowedOrigin, jsonResponse, readJsonBody } from '../_shared/http.ts'

function defaultKeyFromJson(name: string): string | undefined {
  const value = Deno.env.get(name)
  if (!value) return undefined
  try {
    return JSON.parse(value).default
  } catch {
    return undefined
  }
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return corsPreflight(request)
  if (!isAllowedOrigin(request.headers.get('Origin'))) return jsonResponse(request, 403, { error: 'This website origin is not allowed.' })
  if (request.method !== 'POST') return jsonResponse(request, 405, { error: 'Method not allowed.' })

  const authorization = request.headers.get('Authorization')
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return jsonResponse(request, 401, { error: 'Sign in to delete your account.' })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = defaultKeyFromJson('SUPABASE_PUBLISHABLE_KEYS') ?? Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = defaultKeyFromJson('SUPABASE_SECRET_KEYS') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse(request, 500, { error: 'Account deletion is not configured.' })
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: { user }, error: userError } = await userClient.auth.getUser(token)
  if (userError || !user?.email) return jsonResponse(request, 401, { error: 'Your session is no longer valid.' })

  const body = await readJsonBody(request, 2_048)
  if (!body.ok) return jsonResponse(request, body.tooLarge ? 413 : 400, { error: body.tooLarge ? 'The request is too large.' : 'Send a valid JSON request.' })
  const payload = body.value as { confirmation?: unknown } | null
  if (!isValidDeleteConfirmation(payload?.confirmation, user.email)) {
    return jsonResponse(request, 400, { error: 'The deletion confirmation did not match.' })
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const [coachResult, adminResult] = await Promise.all([
    adminClient.from('coaches').select('profile_id').eq('profile_id', user.id).maybeSingle(),
    adminClient.from('admin_users').select('profile_id').eq('profile_id', user.id).maybeSingle(),
  ])
  if (coachResult.error || adminResult.error) {
    return jsonResponse(request, 500, { error: 'Account permissions could not be verified.' })
  }
  if (coachResult.data || adminResult.data) {
    return jsonResponse(request, 409, { error: 'Coach and administrator accounts must be transferred by an administrator before deletion.' })
  }

  const { error: newsletterError } = await adminClient.from('newsletter_subscribers').delete().eq('email', user.email)
  if (newsletterError) return jsonResponse(request, 500, { error: 'Your email subscription could not be removed.' })

  const { error: deleteError } = await adminClient.auth.admin.deleteUser(user.id)
  if (deleteError) return jsonResponse(request, 500, { error: 'Your account could not be deleted. Please try again.' })

  console.info('security_event', JSON.stringify({
    event: 'customer_account_deleted',
    function: 'delete-account',
    request_id: request.headers.get('sb-request-id') ?? undefined,
  }))
  return jsonResponse(request, 200, { message: 'Account deleted.' })
})

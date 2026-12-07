import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function defaultKeyFromJson(name: string): string | undefined {
  const value = Deno.env.get(name)
  if (!value) return undefined
  try {
    return JSON.parse(value).default
  } catch {
    return undefined
  }
}

function response(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function getParagraphs(markdown: string): string[] {
  return markdown
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n+/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return response(405, { error: 'Method not allowed.' })

  const authorization = request.headers.get('Authorization')
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return response(401, { error: 'Sign in as an administrator.' })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const publishableKey = defaultKeyFromJson('SUPABASE_PUBLISHABLE_KEYS') ?? Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = defaultKeyFromJson('SUPABASE_SECRET_KEYS') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const openAiApiKey = Deno.env.get('OPENAI_API_KEY')
  if (!supabaseUrl || !publishableKey || !serviceRoleKey || !openAiApiKey) {
    return response(500, { error: 'Blog embedding is not configured. Check the Supabase Edge Function secrets.' })
  }

  const userClient = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: { user }, error: userError } = await userClient.auth.getUser(token)
  if (userError || !user) return response(401, { error: 'Your sign-in session is no longer valid.' })

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: admin, error: adminError } = await adminClient
    .from('admin_users').select('profile_id').eq('profile_id', user.id).maybeSingle()
  if (adminError) return response(500, { error: 'Administrator permissions could not be verified.' })
  if (!admin) return response(403, { error: 'Admin access required.' })

  const payload = await request.json().catch(() => null)
  const postId = typeof payload?.post_id === 'string' ? payload.post_id : ''
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(postId)) {
    return response(400, { error: 'A valid blog post ID is required.' })
  }

  const { data: post, error: postError } = await adminClient.from('blog_posts')
    .select('id,slug,body_markdown').eq('id', postId).maybeSingle()
  if (postError) return response(500, { error: 'The blog post could not be loaded for embedding.' })
  if (!post) return response(404, { error: 'Blog post not found.' })

  const paragraphs = getParagraphs(post.body_markdown)
  if (!paragraphs.length) return response(400, { error: 'The post has no paragraphs to embed.' })
  if (paragraphs.length > 200 || paragraphs.some((paragraph) => paragraph.length > 16000)) {
    return response(413, { error: 'This post is too large to embed in one operation. Shorten very long paragraphs or split the post.' })
  }

  await adminClient.from('blog_posts').update({ embedding_status: 'processing', embedding_error: null }).eq('id', postId)
  try {
    const inputs: Array<{ index: number; embedding: number[] }> = []
    for (let start = 0; start < paragraphs.length; start += 64) {
      const batch = paragraphs.slice(start, start + 64)
      const openAiResponse = await fetch('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openAiApiKey}`,
        },
        body: JSON.stringify({ model: 'text-embedding-3-small', input: batch, dimensions: 1536 }),
      })
      if (!openAiResponse.ok) {
        const errorBody = await openAiResponse.json().catch(() => null) as { error?: { message?: string } } | null
        throw new Error(errorBody?.error?.message || 'The embedding provider returned an error.')
      }
      const result = await openAiResponse.json() as { data?: Array<{ index: number; embedding: number[] }> }
      if (!result.data || result.data.length !== batch.length) throw new Error('The embedding provider returned an incomplete response.')
      result.data.forEach((entry) => inputs.push({ index: start + entry.index, embedding: entry.embedding }))
    }

    const publicSiteUrl = Deno.env.get('PUBLIC_SITE_URL')?.replace(/\/$/, '') ?? ''
    const sourceUrl = `${publicSiteUrl}/#blog/${post.slug}`
    const chunks = inputs.sort((a, b) => a.index - b.index).map(({ index, embedding }) => ({
      source_type: 'blog',
      source_id: post.id,
      source_url: sourceUrl,
      chunk_index: index,
      paragraph_number: index,
      start_seconds: null,
      end_seconds: null,
      content: paragraphs[index],
      embedding,
      indexed_at: new Date().toISOString(),
    }))

    const { error: upsertError } = await adminClient.from('content_chunks')
      .upsert(chunks, { onConflict: 'source_type,source_id,chunk_index' })
    if (upsertError) throw new Error('The generated embeddings could not be saved.')
    const { error: removeOldChunksError } = await adminClient.from('content_chunks')
      .delete().eq('source_type', 'blog').eq('source_id', post.id).gt('chunk_index', chunks.length - 1)
    if (removeOldChunksError) throw new Error('The old paragraph embeddings could not be cleaned up.')
    const { error: statusError } = await adminClient.from('blog_posts').update({
      embedding_status: 'ready',
      embedding_error: null,
      embeddings_updated_at: new Date().toISOString(),
    }).eq('id', postId)
    if (statusError) throw new Error('The embedding status could not be recorded.')
    return response(200, { ok: true, paragraph_count: chunks.length })
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : 'Embedding generation failed.'
    await adminClient.from('blog_posts').update({ embedding_status: 'failed', embedding_error: message }).eq('id', postId)
    return response(502, { error: 'The post was saved, but paragraph embeddings could not be generated. You can retry from the Blog section.' })
  }
})

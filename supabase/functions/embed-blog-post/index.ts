import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { splitMarkdownParagraphs } from '../../../src/model/MarkdownParagraphs.ts'
import { createOpenAiEmbeddings } from '../_shared/openAiEmbeddings.ts'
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
  if (!token) return jsonResponse(request, 401, { error: 'Sign in as an administrator.' })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const publishableKey = defaultKeyFromJson('SUPABASE_PUBLISHABLE_KEYS') ?? Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = defaultKeyFromJson('SUPABASE_SECRET_KEYS') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const openAiApiKey = Deno.env.get('OPENAI_API_KEY')
  if (!supabaseUrl || !publishableKey || !serviceRoleKey || !openAiApiKey) {
    return jsonResponse(request, 500, { error: 'Blog embedding is not configured.' })
  }

  const userClient = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: { user }, error: userError } = await userClient.auth.getUser(token)
  if (userError || !user) return jsonResponse(request, 401, { error: 'Your sign-in session is no longer valid.' })

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: admin, error: adminError } = await adminClient
    .from('admin_users').select('profile_id').eq('profile_id', user.id).maybeSingle()
  if (adminError) return jsonResponse(request, 500, { error: 'Administrator permissions could not be verified.' })
  if (!admin) {
    console.warn('security_event', JSON.stringify({ event: 'edge_admin_access_denied', function: 'embed-blog-post' }))
    return jsonResponse(request, 403, { error: 'Admin access required.' })
  }

  const { data: allowed, error: rateLimitError } = await adminClient.rpc('consume_edge_action_limit', {
    requested_action: 'blog_embedding',
    requested_subject: user.id,
  })
  if (rateLimitError) return jsonResponse(request, 503, { error: 'Embedding requests are temporarily unavailable.' })
  if (!allowed) {
    console.warn('security_event', JSON.stringify({ event: 'edge_rate_limit_reached', function: 'embed-blog-post' }))
    return jsonResponse(request, 429, { error: 'Embedding requests are limited. Please try again later.' })
  }

  const body = await readJsonBody(request, 2_048)
  if (!body.ok) return jsonResponse(request, body.tooLarge ? 413 : 400, { error: body.tooLarge ? 'The request is too large.' : 'Send a valid JSON request.' })
  const payload = body.value as { post_id?: unknown } | null
  const postId = typeof payload?.post_id === 'string' ? payload.post_id : ''
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(postId)) {
    return jsonResponse(request, 400, { error: 'A valid blog post ID is required.' })
  }

  const { data: post, error: postError } = await adminClient.from('blog_posts')
    .select('id,slug,title,body_markdown').eq('id', postId).maybeSingle()
  if (postError) return jsonResponse(request, 500, { error: 'The blog post could not be loaded for embedding.' })
  if (!post) return jsonResponse(request, 404, { error: 'Blog post not found.' })

  const paragraphs = splitMarkdownParagraphs(post.body_markdown)
  if (!paragraphs.length) return jsonResponse(request, 400, { error: 'The post has no paragraphs to embed.' })
  if (paragraphs.length > 200 || paragraphs.some((paragraph) => paragraph.length > 16000)) {
    return jsonResponse(request, 413, { error: 'This post is too large to embed in one operation. Shorten very long paragraphs or split the post.' })
  }

  await adminClient.from('blog_posts').update({ embedding_status: 'processing', embedding_error: null }).eq('id', postId)
  try {
    const embeddings = await createOpenAiEmbeddings(paragraphs, openAiApiKey)

    const publicSiteUrl = Deno.env.get('PUBLIC_SITE_URL')?.replace(/\/$/, '') ?? ''
    const sourceUrl = `${publicSiteUrl}/#blog/${post.slug}`
    const chunks = paragraphs.map((content, index) => ({
      source_type: 'blog',
      source_id: post.id,
      source_title: post.title,
      source_url: sourceUrl,
      chunk_index: index,
      paragraph_number: index,
      start_seconds: null,
      end_seconds: null,
      content,
      embedding: embeddings[index],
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
    return jsonResponse(request, 200, { ok: true, paragraph_count: chunks.length })
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : 'Embedding generation failed.'
    await adminClient.from('blog_posts').update({ embedding_status: 'failed', embedding_error: message }).eq('id', postId)
    return jsonResponse(request, 502, { error: 'The post was saved, but paragraph embeddings could not be generated. You can retry from the Blog section.' })
  }
})

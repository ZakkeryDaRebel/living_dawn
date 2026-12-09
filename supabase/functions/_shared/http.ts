const corsMethods = 'POST, OPTIONS'
const corsHeadersAllowed = 'authorization, x-client-info, apikey, content-type'

function allowedOrigins(): Set<string> {
  const configured = [
    ...(Deno.env.get('CORS_ALLOWED_ORIGINS') ?? '').split(','),
    Deno.env.get('PUBLIC_SITE_URL') ?? '',
  ]
  return new Set(configured.map((value) => {
    try { return new URL(value.trim()).origin } catch { return '' }
  }).filter(Boolean))
}

export function isAllowedOrigin(origin: string | null): boolean {
  return !origin || allowedOrigins().has(origin)
}

export function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('Origin')
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': corsHeadersAllowed,
    'Access-Control-Allow-Methods': corsMethods,
    'Vary': 'Origin',
  }
  if (origin && allowedOrigins().has(origin)) headers['Access-Control-Allow-Origin'] = origin
  return headers
}

export function corsPreflight(request: Request): Response {
  if (!isAllowedOrigin(request.headers.get('Origin'))) return new Response(null, { status: 403 })
  return new Response(null, { status: 204, headers: corsHeaders(request) })
}

export function jsonResponse(request: Request, status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(request), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

export async function readJsonBody(request: Request, maxBytes: number): Promise<
  { ok: true; value: unknown } | { ok: false; tooLarge: boolean }
> {
  const contentType = request.headers.get('Content-Type') ?? ''
  if (!/^application\/json(?:\s*;|\s*$)/i.test(contentType)) return { ok: false, tooLarge: false }
  const length = Number(request.headers.get('Content-Length') ?? 0)
  if (Number.isFinite(length) && length > maxBytes) return { ok: false, tooLarge: true }
  if (!request.body) return { ok: false, tooLarge: false }

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let byteLength = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      byteLength += value.byteLength
      if (byteLength > maxBytes) {
        await reader.cancel()
        return { ok: false, tooLarge: true }
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  const combined = new Uint8Array(byteLength)
  let offset = 0
  for (const chunk of chunks) {
    combined.set(chunk, offset)
    offset += chunk.byteLength
  }
  try {
    return { ok: true, value: JSON.parse(new TextDecoder().decode(combined)) as unknown }
  } catch {
    return { ok: false, tooLarge: false }
  }
}

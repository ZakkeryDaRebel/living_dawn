type EdgeTestContext = {
  createSupabaseClient: (url: string, key: string, options?: unknown) => unknown
}

export function createClient(url: string, key: string, options?: unknown): unknown {
  const context = (globalThis as typeof globalThis & { __edgeTestContext?: EdgeTestContext }).__edgeTestContext
  if (!context) throw new Error('Edge test Supabase context was not configured.')
  return context.createSupabaseClient(url, key, options)
}

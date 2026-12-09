export async function createOpenAiEmbeddings(input: string[], apiKey: string): Promise<number[][]> {
  const embeddings: number[][] = []
  for (let start = 0; start < input.length; start += 64) {
    const batch = input.slice(start, start + 64)
    const result = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      signal: AbortSignal.timeout(20_000),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ model: 'text-embedding-3-small', input: batch, dimensions: 1536 }),
    })
    if (!result.ok) {
      const errorBody = await result.json().catch(() => null) as { error?: { message?: string } } | null
      throw new Error(errorBody?.error?.message || 'The embedding provider returned an error.')
    }
    const response = await result.json() as { data?: Array<{ index: number; embedding: number[] }> }
    if (!response.data || response.data.length !== batch.length) {
      throw new Error('The embedding provider returned an incomplete response.')
    }
    const ordered = new Array<number[]>(batch.length)
    for (const entry of response.data) {
      if (!Number.isInteger(entry.index) || entry.index < 0 || entry.index >= batch.length) {
        throw new Error('The embedding provider returned an invalid result order.')
      }
      ordered[entry.index] = entry.embedding
    }
    if (ordered.some((embedding) => !embedding || embedding.length !== 1536)) {
      throw new Error('The embedding provider returned an invalid vector.')
    }
    embeddings.push(...ordered)
  }
  return embeddings
}

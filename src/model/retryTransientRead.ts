export async function retryTransientRead(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
  if (method.toUpperCase() !== 'GET') return fetch(input, init)
  const sourceSignal = init?.signal ?? (input instanceof Request ? input.signal : undefined)

  for (let attempt = 0; ; attempt += 1) {
    try {
      const requestInput = input instanceof Request ? input.clone() : input
      const signal = sourceSignal
        ? AbortSignal.any([sourceSignal, AbortSignal.timeout(12_000)])
        : AbortSignal.timeout(12_000)
      const response = await fetch(requestInput, { ...init, signal })
      if (![502, 503, 504].includes(response.status) || attempt >= 2) return response
      await response.body?.cancel()
    } catch (error) {
      if (sourceSignal?.aborted || attempt >= 2) throw error
    }
    await new Promise((resolve) => setTimeout(resolve, (150 * 2 ** attempt) + Math.random() * 100))
  }
}

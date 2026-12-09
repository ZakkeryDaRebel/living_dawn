import { retryTransientRead } from '../../src/model/retryTransientRead'

describe('retryTransientRead', () => {
  afterEach(() => jest.restoreAllMocks())

  it('retries transient GET responses and returns the successful response', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response('available', { status: 200 }))

    const response = await retryTransientRead('https://api.example.test/public')

    expect(response.status).toBe(200)
    expect(await response.text()).toBe('available')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0][1]?.signal).toBeDefined()
  })

  it('does not retry non-GET requests', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 503 }))

    const response = await retryTransientRead('https://api.example.test/mutation', { method: 'POST' })

    expect(response.status).toBe(503)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('returns the final transient response after the retry limit', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 504 }))

    const response = await retryTransientRead('https://api.example.test/public')

    expect(response.status).toBe(504)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('retries network errors but stops immediately when the caller aborts', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new TypeError('network unavailable'))
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
    await expect(retryTransientRead('https://api.example.test/public')).resolves.toHaveProperty('status', 200)
    expect(fetchMock).toHaveBeenCalledTimes(2)

    const controller = new AbortController()
    controller.abort()
    fetchMock.mockClear().mockRejectedValue(new DOMException('aborted', 'AbortError'))
    await expect(retryTransientRead('https://api.example.test/public', { signal: controller.signal })).rejects.toThrow('aborted')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

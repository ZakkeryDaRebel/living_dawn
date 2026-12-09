import { createOpenAiEmbeddings } from '../../supabase/functions/_shared/openAiEmbeddings'

const vector = (value: number) => Array(1536).fill(value)

describe('createOpenAiEmbeddings', () => {
  afterEach(() => jest.restoreAllMocks())

  it('returns no embeddings and skips the provider for empty input', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch')

    await expect(createOpenAiEmbeddings([], 'test-key')).resolves.toEqual([])

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('batches inputs and restores provider result order', async () => {
    const firstBatch = Array.from({ length: 64 }, (_, index) => ({ index, embedding: vector(index) })).reverse()
    const fetchMock = jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: firstBatch }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ index: 0, embedding: vector(64) }] }), { status: 200 }))

    const embeddings = await createOpenAiEmbeddings(Array.from({ length: 65 }, (_, index) => `paragraph ${index}`), 'test-key')

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(embeddings).toHaveLength(65)
    expect(embeddings[0][0]).toBe(0)
    expect(embeddings[63][0]).toBe(63)
    expect(embeddings[64][0]).toBe(64)
  })

  it('reports provider errors and safely handles an unreadable error body', async () => {
    jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'provider unavailable' } }), { status: 503 }))
      .mockResolvedValueOnce(new Response('not-json', { status: 503 }))

    await expect(createOpenAiEmbeddings(['one'], 'test-key')).rejects.toThrow('provider unavailable')
    await expect(createOpenAiEmbeddings(['one'], 'test-key')).rejects.toThrow('The embedding provider returned an error.')
  })

  it('rejects incomplete, out-of-order, and invalid-size vectors', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ index: 1, embedding: vector(1) }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ index: 0, embedding: [0.1] }] }), { status: 200 }))

    await expect(createOpenAiEmbeddings(['one'], 'test-key')).rejects.toThrow('incomplete response')
    await expect(createOpenAiEmbeddings(['one'], 'test-key')).rejects.toThrow('invalid result order')
    await expect(createOpenAiEmbeddings(['one'], 'test-key')).rejects.toThrow('invalid vector')
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
})

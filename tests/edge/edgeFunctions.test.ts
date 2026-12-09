type TestResult = { data?: unknown; error?: unknown }
type EdgeTestContext = {
  createSupabaseClient: jest.Mock
  handler?: (request: Request) => Promise<Response>
  env: Record<string, string>
  results: Record<string, TestResult>
  singles: Record<string, TestResult>
  rpcResults: Record<string, TestResult>
  authUser: TestResult
  deletedUser: TestResult
}

const context: EdgeTestContext = {
  createSupabaseClient: jest.fn(),
  env: {}, results: {}, singles: {}, rpcResults: {},
  authUser: { data: { user: { id: 'user-1', email: 'member@example.test' } }, error: null },
  deletedUser: { data: { user: { id: 'user-1' } }, error: null },
}

function makeClient() {
  const tableCallLog: Array<{ table: string; method: string; args: unknown[] }> = []
  const client = {
    tableCallLog,
    auth: {
      getUser: jest.fn().mockImplementation(async () => context.authUser),
      admin: { deleteUser: jest.fn().mockImplementation(async () => context.deletedUser) },
    },
    rpc: jest.fn().mockImplementation(async (name: string) => context.rpcResults[name] ?? { data: [], error: null }),
    from: jest.fn((table: string) => {
      const builder: Record<string, unknown> = {}
      const result = () => context.results[table] ?? { data: [], error: null }
      for (const method of ['select', 'eq', 'neq', 'not', 'lte', 'gt', 'in', 'update', 'delete', 'upsert']) {
        builder[method] = (...args: unknown[]) => {
          tableCallLog.push({ table, method, args })
          return builder
        }
      }
      builder.maybeSingle = jest.fn(async () => context.singles[table] ?? { data: null, error: null })
      builder.then = (resolve: (value: TestResult) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(result()).then(resolve, reject)
      return builder
    }),
  }
  return client
}

function setupFunction(name: 'ask-living-dawn' | 'delete-account' | 'embed-blog-post') {
  jest.resetModules()
  context.handler = undefined
  context.env = {
    CORS_ALLOWED_ORIGINS: 'https://livingdawn.example',
    PUBLIC_SITE_URL: 'https://livingdawn.example',
    SUPABASE_URL: 'https://supabase.example',
    SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: 'public-key' }),
    SUPABASE_SECRET_KEYS: JSON.stringify({ default: 'service-key' }),
    OPENAI_API_KEY: 'test-openai-key',
  }
  context.results = {}
  context.singles = {}
  context.rpcResults = {}
  context.authUser = { data: { user: { id: 'user-1', email: 'member@example.test' } }, error: null }
  context.deletedUser = { data: { user: { id: 'user-1' } }, error: null }
  context.createSupabaseClient.mockReset().mockImplementation(() => makeClient())

  const deno = {
    env: { get: (key: string) => context.env[key] },
    serve: (handler: (request: Request) => Promise<Response>) => { context.handler = handler },
  }
  Object.defineProperty(globalThis, 'Deno', { configurable: true, value: deno })
  Object.defineProperty(globalThis, '__edgeTestContext', { configurable: true, value: context })
  // Import after installing Deno shims so the module registers its handler into this test context.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require(`../../supabase/functions/${name}/index.ts`)
  if (!context.handler) throw new Error(`${name} did not register a request handler.`)
  return { handler: context.handler, client: () => context.createSupabaseClient.mock.results.at(-1)?.value }
}

function request(path: string, body?: unknown, init: { method?: string; origin?: string; authorization?: string; contentType?: string } = {}): Request {
  return new Request(`https://edge.example/${path}`, {
    method: init.method ?? 'POST',
    headers: {
      ...(init.origin === undefined ? { Origin: 'https://livingdawn.example' } : init.origin ? { Origin: init.origin } : {}),
      ...(init.authorization ? { Authorization: init.authorization } : {}),
      ...(body === undefined ? {} : { 'Content-Type': init.contentType ?? 'application/json' }),
    },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  })
}

async function json(response: Response): Promise<Record<string, unknown>> {
  return await response.json() as Record<string, unknown>
}

function mockEmbeddingResponse(count: number): Response {
  const data = Array.from({ length: count }, (_, index) => ({ index, embedding: Array(1536).fill(index + 0.01) }))
  return new Response(JSON.stringify({ data }), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

describe('Supabase Edge Function request boundaries', () => {
  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    jest.spyOn(console, 'info').mockImplementation(() => undefined)
  })

  afterEach(() => {
    jest.restoreAllMocks()
    delete (globalThis as typeof globalThis & { Deno?: unknown }).Deno
    delete (globalThis as typeof globalThis & { __edgeTestContext?: unknown }).__edgeTestContext
  })

  it.each(['ask-living-dawn', 'delete-account', 'embed-blog-post'] as const)(
    '%s rejects disallowed origins before creating a privileged client', async (name) => {
      const { handler } = setupFunction(name)

      const response = await handler(request(name, {}, { origin: 'https://attacker.example' }))

      expect(response.status).toBe(403)
      expect(context.createSupabaseClient).not.toHaveBeenCalled()
      expect(await json(response)).toEqual({ error: 'This website origin is not allowed.' })
    },
  )

  it.each(['ask-living-dawn', 'delete-account', 'embed-blog-post'] as const)(
    '%s handles CORS preflight and rejects other methods', async (name) => {
      const { handler } = setupFunction(name)

      const preflight = await handler(request(name, undefined, { method: 'OPTIONS' }))
      expect(preflight.status).toBe(204)
      expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('https://livingdawn.example')
      expect((await handler(request(name, undefined, { method: 'GET' }))).status).toBe(405)
      expect(context.createSupabaseClient).not.toHaveBeenCalled()
    },
  )

  it('delete-account requires a bearer token and valid user before account operations', async () => {
    const { handler } = setupFunction('delete-account')
    expect((await handler(request('delete-account', { confirmation: 'member@example.test' }))).status).toBe(401)
    expect(context.createSupabaseClient).not.toHaveBeenCalled()

    const authenticated = setupFunction('delete-account')
    context.authUser = { data: { user: null }, error: new Error('expired') }
    const response = await authenticated.handler(request('delete-account', { confirmation: 'member@example.test' }, { authorization: 'Bearer expired-token' }))
    expect(response.status).toBe(401)
    expect(context.createSupabaseClient).toHaveBeenCalledTimes(1)
  })

  it('delete-account refuses coach/admin accounts before removing subscriptions or users', async () => {
    const { handler } = setupFunction('delete-account')
    context.singles.coaches = { data: { profile_id: 'user-1' }, error: null }

    const response = await handler(request('delete-account', { confirmation: 'I agree to delete my account member@example.test' }, { authorization: 'Bearer valid-token' }))

    expect(response.status).toBe(409)
    const clients = context.createSupabaseClient.mock.results.map((result) => result.value)
    expect(clients[1].auth.admin.deleteUser).not.toHaveBeenCalled()
    expect(clients[1].tableCallLog.some((call: { table: string; method: string }) => call.table === 'newsletter_subscribers' && call.method === 'delete')).toBe(false)
  })

  it('delete-account requires exact confirmation and removes the user only after subscription cleanup', async () => {
    const { handler } = setupFunction('delete-account')
    const mismatch = await handler(request('delete-account', { confirmation: 'I agree to delete my account wrong@example.test' }, { authorization: 'Bearer valid-token' }))
    expect(mismatch.status).toBe(400)
    expect(context.createSupabaseClient).toHaveBeenCalledTimes(1)

    const { handler: validHandler } = setupFunction('delete-account')
    const response = await validHandler(request('delete-account', { confirmation: 'I agree to delete my account member@example.test' }, { authorization: 'Bearer valid-token' }))
    expect(response.status).toBe(200)
    expect(await json(response)).toEqual({ message: 'Account deleted.' })
    const clients = context.createSupabaseClient.mock.results.map((result) => result.value)
    expect(clients[1].tableCallLog.some((call: { table: string; method: string }) => call.table === 'newsletter_subscribers' && call.method === 'delete')).toBe(true)
    expect(clients[1].auth.admin.deleteUser).toHaveBeenCalledWith('user-1')
  })

  it('embed-blog-post requires authentication and an administrator role', async () => {
    const { handler } = setupFunction('embed-blog-post')
    expect((await handler(request('embed-blog-post', { post_id: '01234567-89ab-4cde-8123-0123456789ab' }))).status).toBe(401)

    const authenticated = setupFunction('embed-blog-post')
    context.singles.admin_users = { data: null, error: null }
    const response = await authenticated.handler(request('embed-blog-post', { post_id: '01234567-89ab-4cde-8123-0123456789ab' }, { authorization: 'Bearer valid-token' }))
    expect(response.status).toBe(403)
    expect(context.createSupabaseClient.mock.results).toHaveLength(2)
    expect(context.createSupabaseClient.mock.results[1].value.rpc).not.toHaveBeenCalled()
  })

  it('embed-blog-post applies rate limits and validates IDs before loading posts', async () => {
    const { handler } = setupFunction('embed-blog-post')
    context.singles.admin_users = { data: { profile_id: 'user-1' }, error: null }
    context.rpcResults.consume_edge_action_limit = { data: false, error: null }
    const limited = await handler(request('embed-blog-post', { post_id: 'bad-id' }, { authorization: 'Bearer valid-token' }))
    expect(limited.status).toBe(429)

    const { handler: validateHandler } = setupFunction('embed-blog-post')
    context.singles.admin_users = { data: { profile_id: 'user-1' }, error: null }
    const invalidId = await validateHandler(request('embed-blog-post', { post_id: 'bad-id' }, { authorization: 'Bearer valid-token' }))
    expect(invalidId.status).toBe(400)
    const clients = context.createSupabaseClient.mock.results.map((result) => result.value)
    expect(clients.at(-1).from).not.toHaveBeenCalledWith('blog_posts')
  })

  it('embed-blog-post records embeddings only for an administrator and marks the post ready', async () => {
    const { handler } = setupFunction('embed-blog-post')
    context.singles.admin_users = { data: { profile_id: 'user-1' }, error: null }
    context.singles.blog_posts = {
      data: { id: '01234567-89ab-4cde-8123-0123456789ab', slug: 'healthy-habits', title: 'Healthy habits', body_markdown: 'First paragraph.\n\nSecond paragraph.' },
      error: null,
    }
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(mockEmbeddingResponse(2))

    const response = await handler(request('embed-blog-post', { post_id: '01234567-89ab-4cde-8123-0123456789ab' }, { authorization: 'Bearer valid-token' }))

    expect(response.status).toBe(200)
    expect(await json(response)).toEqual({ ok: true, paragraph_count: 2 })
    const adminClient = context.createSupabaseClient.mock.results[1].value
    expect(adminClient.from).toHaveBeenCalledWith('content_chunks')
    expect(adminClient.tableCallLog.some((call: { table: string; method: string }) => call.table === 'content_chunks' && call.method === 'upsert')).toBe(true)
    expect(adminClient.tableCallLog.some((call: { table: string; method: string; args: unknown[] }) => call.table === 'blog_posts' && call.method === 'update' && JSON.stringify(call.args).includes('ready'))).toBe(true)
  })

  it('embed-blog-post rejects malformed and oversized bodies', async () => {
    const { handler } = setupFunction('embed-blog-post')
    context.singles.admin_users = { data: { profile_id: 'user-1' }, error: null }
    const missingJson = await handler(request('embed-blog-post', '{', { authorization: 'Bearer valid-token' }))
    expect(missingJson.status).toBe(400)
    expect(context.createSupabaseClient).toHaveBeenCalledTimes(2)

    const { handler: largeHandler } = setupFunction('embed-blog-post')
    context.singles.admin_users = { data: { profile_id: 'user-1' }, error: null }
    const large = await largeHandler(request('embed-blog-post', { padding: 'x'.repeat(3_000) }, { authorization: 'Bearer valid-token' }))
    expect(large.status).toBe(413)
  })

  it('ask-living-dawn validates request shape and enforces its rate limit', async () => {
    const { handler } = setupFunction('ask-living-dawn')
    expect((await handler(request('ask-living-dawn', { question: '' }))).status).toBe(400)
    expect((await handler(request('ask-living-dawn', { question: 'x'.repeat(1001) }))).status).toBe(400)
    expect(context.createSupabaseClient).not.toHaveBeenCalled()

    const { handler: limitedHandler } = setupFunction('ask-living-dawn')
    context.rpcResults.consume_living_dawn_rag_limit = { data: false, error: null }
    const response = await limitedHandler(request('ask-living-dawn', { question: 'What services are available?' }))
    expect(response.status).toBe(429)
    expect(await json(response)).toHaveProperty('error')
  })

  it('ask-living-dawn returns a safe fallback when the published database has no matching evidence', async () => {
    const { handler } = setupFunction('ask-living-dawn')
    const embedding = Array(1536).fill(0.01)
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ data: [{ index: 0, embedding }] }), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    }))
    context.rpcResults.match_public_living_dawn_content = { data: [], error: null }

    const response = await handler(request('ask-living-dawn', { question: 'What services are available?' }))

    expect(response.status).toBe(200)
    expect(await json(response)).toMatchObject({ fallback: true, sources: [] })
    expect(context.createSupabaseClient).toHaveBeenCalledTimes(1)
    expect(context.createSupabaseClient.mock.results[0].value.from).toHaveBeenCalledWith('site_content')
    expect(context.createSupabaseClient.mock.results[0].value.from).not.toHaveBeenCalledWith('profiles')
  })

  it('ask-living-dawn only returns sources supported by retrieved database evidence', async () => {
    const { handler } = setupFunction('ask-living-dawn')
    context.results.services = { data: [{
      id: 'service-1', coach_id: 'coach-1', name: 'Movement class', short_description: 'A gentle class.',
      service_type: 'group_class', category: 'yoga_movement', base_price_cents: 2500, currency: 'USD', duration_minutes: 60,
    }], error: null }
    context.results.public_coaches = { data: [{
      profile_id: 'coach-1', full_name: 'Jordan Coach', bio: 'A practical coach.', credentials: 'NBC-HWC', specialties: ['movement'],
    }], error: null }
    context.results.sessions = { data: [{
      id: 'session-1', service_id: 'service-1', starts_at: '2030-06-01T16:00:00Z', ends_at: '2030-06-01T17:00:00Z',
      location: 'Studio', capacity: 4, status: 'open',
    }], error: null }
    context.results.podcast_episodes = { data: [{
      id: 'podcast-1', title: 'Small steps', description: 'Ideas for change.', audio_url: 'https://audio.example/one.mp3',
      published_at: '2030-01-01T00:00:00Z', duration_seconds: 600,
    }], error: null }
    context.results.site_content = { data: [{
      id: 'site-1', page_key: 'about', section_key: 'intro', eyebrow: 'About us', accent_text: 'Personal care', title: 'Living Dawn', body: 'Thoughtful coaching.',
    }], error: null }
    context.rpcResults.get_public_session_availability = { data: [{ session_id: 'session-1', reserved_seats: 1 }], error: null }
    const source = {
      source_type: 'service', source_id: 'service-1', source_title: 'Movement class',
      source_url: 'https://livingdawn.example/#offerings', content: 'A movement class is available.', similarity: 0.91,
    }
    context.rpcResults.match_public_living_dawn_content = { data: [
      source,
      { ...source, content: 'An additional service detail.', similarity: 0.88 },
      { ...source, source_id: 'noise', similarity: 0.1 },
    ], error: null }
    jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(mockEmbeddingResponse(6))
      .mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ message: { content: 'A movement class is available [1].' } }] }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      }))

    const response = await handler(request('ask-living-dawn', { question: 'What classes can I take?' }))

    expect(response.status).toBe(200)
    expect(await json(response)).toEqual({
      answer: 'A movement class is available [1].',
      sources: [{ title: 'Movement class', url: 'https://livingdawn.example/#offerings', type: 'service' }],
      fallback: false,
    })
    const completionRequest = JSON.parse(String(jest.mocked(globalThis.fetch).mock.calls[1][1]?.body))
    expect(completionRequest.messages[1].content).toContain('A movement class is available.')
    expect(completionRequest.messages[1].content).toContain('What classes can I take?')
    const adminClient = context.createSupabaseClient.mock.results[0].value
    expect(adminClient.tableCallLog.some((call: { table: string; method: string }) => call.table === 'content_chunks' && call.method === 'upsert')).toBe(true)
  })
})

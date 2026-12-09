import { createClient } from '@supabase/supabase-js'
import publicConfig from '../../config.public.json'
import { SupabaseService, SupabaseServiceFactory } from '../../src/model/SupabaseService'

function serviceWithFetch(fetchMock: typeof fetch): SupabaseService {
  const client = createClient(publicConfig.SUPABASE_DEV_URL, publicConfig.SUPABASE_DEV_PUBLISHABLE_KEY, {
    global: { fetch: fetchMock },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  return new SupabaseService(client)
}

describe('SupabaseService integration', () => {
  it('factory creates independent service instances', () => {
    const factory = new SupabaseServiceFactory()
    const first = factory.create()
    const second = factory.create()

    expect(first).toBeInstanceOf(SupabaseService)
    expect(second).toBeInstanceOf(SupabaseService)
    expect(first).not.toBe(second)
  })

  it('queries published services and open future sessions, then groups sessions by service', async () => {
    const requests: URL[] = []
    const fetchMock: typeof fetch = async (input) => {
      const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
      requests.push(url)
      if (url.pathname.endsWith('/services')) {
        return new Response(JSON.stringify([
          { id: 'service-a', coach_id: 'coach-a', name: 'A Class', short_description: 'Description', service_type: 'group_class', category: 'yoga_movement', base_price_cents: 2000, currency: 'USD', duration_minutes: 60, service_image_paths: [] },
          { id: 'service-b', coach_id: 'coach-b', name: 'B Session', short_description: null, service_type: 'appointment', category: 'health_coaching', base_price_cents: 6500, currency: 'USD', duration_minutes: 60, service_image_paths: [] },
        ]), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (url.pathname.endsWith('/rpc/get_public_session_availability')) {
        return new Response(JSON.stringify([
          { session_id: 'session-a1', reserved_seats: 2 },
          { session_id: 'session-a2', reserved_seats: 0 },
        ]), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (url.pathname.endsWith('/public_coaches')) {
        return new Response(JSON.stringify([
          { profile_id: 'coach-a', full_name: 'Coach Avery', bio: null, credentials: null, specialties: [], profile_image_url: null },
          { profile_id: 'coach-b', full_name: 'Coach Blair', bio: null, credentials: null, specialties: [], profile_image_url: null },
        ]), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return new Response(JSON.stringify([
        { id: 'session-a1', service_id: 'service-a', starts_at: '2030-05-10T16:00:00Z', ends_at: '2030-05-10T17:00:00Z', location: 'Studio', capacity: 10, status: 'open' },
        { id: 'session-a2', service_id: 'service-a', starts_at: '2030-05-17T16:00:00Z', ends_at: '2030-05-17T17:00:00Z', location: null, capacity: 10, status: 'open' },
      ]), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    const result = await serviceWithFetch(fetchMock).getServices()

    expect(requests).toHaveLength(4)
    expect(requests.every((url) => url.hostname === new URL(publicConfig.SUPABASE_DEV_URL).hostname)).toBe(true)
    const serviceRequest = requests.find((url) => url.pathname.endsWith('/services'))!
    const sessionRequest = requests.find((url) => url.pathname.endsWith('/sessions'))!
    expect(serviceRequest.searchParams.get('is_published')).toBe('eq.true')
    expect(serviceRequest.searchParams.get('is_active')).toBe('eq.true')
    expect(sessionRequest.searchParams.get('status')).toBe('eq.open')
    expect(sessionRequest.searchParams.get('starts_at')).toMatch(/^gte\./)
    expect(result).toHaveLength(2)
    expect(result[0].sessions.map((session) => session.id)).toEqual(['session-a1', 'session-a2'])
    expect(result[0].sessions.map((session) => session.reserved_seats)).toEqual([2, 0])
    expect(result.map((service) => service.coach_name)).toEqual(['Coach Avery', 'Coach Blair'])
    expect(result[1].sessions).toEqual([])
  })

  it('surfaces PostgREST errors instead of returning misleading data', async () => {
    const fetchMock: typeof fetch = async () => new Response(JSON.stringify({ message: 'row policy rejected query' }), {
      status: 403,
      headers: { 'content-type': 'application/json' },
    })
    await expect(serviceWithFetch(fetchMock).getServices()).rejects.toMatchObject({ message: 'row policy rejected query' })
  })

  it('returns no roles for an anonymous session without querying manager tables', async () => {
    const requests: string[] = []
    const service = serviceWithFetch(async (input) => {
      requests.push(String(input))
      return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } })
    })

    await expect(service.getManagerAccess()).resolves.toEqual({
      userId: null, coachId: null, isCoach: false, isAdmin: false,
    })
    expect(requests).toEqual([])
  })

  it('rejects anonymous bookings before making an RPC request', async () => {
    const requests: string[] = []
    const service = serviceWithFetch(async (input) => {
      requests.push(String(input))
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })
    })

    await expect(service.reserveSession('session-1')).rejects.toThrow('Sign in or create an account before booking a session.')
    expect(requests).toEqual([])
  })

  it('loads appointment slots through the public RPC with bounded local dates', async () => {
    const requests: Request[] = []
    const slot = {
      local_date: '2030-05-10', starts_at: '2030-05-10T16:00:00Z',
      ends_at: '2030-05-10T17:00:00Z', time_zone: 'America/Denver',
    }
    const service = serviceWithFetch(async (input, init) => {
      requests.push(input instanceof Request ? input : new Request(input, init))
      return new Response(JSON.stringify([slot]), { status: 200, headers: { 'content-type': 'application/json' } })
    })

    await expect(service.getPublicAppointmentAvailability('service-1', '2030-05-01', '2030-06-30')).resolves.toEqual([slot])

    expect(requests).toHaveLength(1)
    expect(new URL(requests[0].url).pathname).toBe('/rest/v1/rpc/get_public_appointment_availability')
    expect(await requests[0].clone().json()).toEqual({
      requested_service_id: 'service-1', requested_start_date: '2030-05-01', requested_end_date: '2030-06-30',
    })
  })

  it('rejects anonymous appointment bookings before calling the reservation RPC', async () => {
    const requests: string[] = []
    const service = serviceWithFetch(async (input) => {
      requests.push(String(input))
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })
    })

    await expect(service.reserveAppointment('service-1', '2030-05-10', '2030-05-10T16:00:00Z'))
      .rejects.toThrow('Sign in or create an account before booking an appointment.')
    expect(requests).toEqual([])
  })

  it('loads the public podcast and coach catalogs', async () => {
    const requests: URL[] = []
    const service = serviceWithFetch(async (input) => {
      const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
      requests.push(url)
      const payload = url.pathname.endsWith('/podcast_episodes')
        ? [{ id: 'episode-1', title: 'Gentle beginnings', description: null, audio_url: 'https://example.test/episode.mp3', published_at: '2030-02-01T00:00:00Z', duration_seconds: 600 }]
        : [{ profile_id: 'coach-public', full_name: 'Public Coach', bio: null, credentials: 'NBC-HWC', specialties: ['movement'] }]
      return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } })
    })

    const podcasts = await service.getPublishedPodcasts()
    const coaches = await service.getActiveCoaches()

    expect(podcasts[0].title).toBe('Gentle beginnings')
    expect(coaches[0].full_name).toBe('Public Coach')
    expect(requests.map((url) => url.pathname)).toEqual([
      '/rest/v1/podcast_episodes', '/rest/v1/public_coaches',
    ])
    expect(requests[0].searchParams.getAll('published_at')).toEqual(
      expect.arrayContaining([expect.stringMatching(/^lte\./)]),
    )
  })

  it('loads published page copy from the public site content table', async () => {
    let requestUrl: URL | undefined
    const blocks = [{
      id: 'block-1', page_key: 'about', content_key: 'about-intro', section_key: 'intro',
      eyebrow: 'Our approach', accent_text: null, title: 'Wellness is personal.', body: 'Copy from Supabase.', sort_order: 10,
    }]
    const service = serviceWithFetch(async (input) => {
      requestUrl = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
      return new Response(JSON.stringify(blocks), { status: 200, headers: { 'content-type': 'application/json' } })
    })

    await expect(service.getPublishedSiteContent('about')).resolves.toEqual(blocks)

    expect(requestUrl?.pathname).toBe('/rest/v1/site_content')
    expect(requestUrl?.searchParams.get('page_key')).toBe('eq.about')
    expect(requestUrl?.searchParams.get('is_published')).toBe('eq.true')
    expect(requestUrl?.searchParams.get('order')).toBe('sort_order.asc')
    expect(requestUrl?.searchParams.get('select')).not.toContain('created_at')
  })

  it('collects admin metrics, monthly revenue, pending payments, and minimal user roles', async () => {
    const requests: string[] = []
    const responses: Record<string, unknown> = {
      get_admin_dashboard_metrics: [{ registered_customers: 7, registrations_7d: 2, deletions_7d: 1, registrations_month: 3, deletions_month: 1 }],
      get_admin_monthly_revenue: [{ revenue_month: '2030-02-01', currency: 'USD', revenue_cents: 5200 }],
      get_admin_pending_payments: [{ payment_id: 'payment-1', status: 'pending', method: 'cash', amount_cents: 1800, currency: 'USD', created_at: '2030-02-01T00:00:00Z', service_name: 'Yoga', session_starts_at: '2030-02-02T00:00:00Z' }],
      get_admin_user_roles: [{ user_id: 'user-1', full_name: 'Customer', role: 'Customer' }],
    }
    const service = serviceWithFetch(async (input) => {
      const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
      requests.push(url.pathname)
      const functionName = url.pathname.split('/').at(-1) ?? ''
      return new Response(JSON.stringify(responses[functionName]), { status: 200, headers: { 'content-type': 'application/json' } })
    })

    const result = await service.getAdminDashboardData()

    expect(result.metrics.registered_customers).toBe(7)
    expect(result.monthlyRevenue[0].revenue_cents).toBe(5200)
    expect(result.pendingPayments[0].service_name).toBe('Yoga')
    expect(result.users).toEqual([{ user_id: 'user-1', full_name: 'Customer', role: 'Customer' }])
    expect(requests).toEqual(expect.arrayContaining([
      '/rest/v1/rpc/get_admin_dashboard_metrics', '/rest/v1/rpc/get_admin_monthly_revenue',
      '/rest/v1/rpc/get_admin_pending_payments', '/rest/v1/rpc/get_admin_user_roles',
    ]))
  })

  it('loads admin blog drafts and published public posts without requesting unrelated content', async () => {
    const requests: URL[] = []
    const service = serviceWithFetch(async (input) => {
      const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
      requests.push(url)
      const payload = url.pathname.endsWith('/blog_posts')
        ? [{ id: 'post-1', slug: 'gentle-rest', title: 'Gentle Rest', excerpt: 'A pause.', body_markdown: 'A paragraph.', cover_image_url: null, status: 'published', published_at: '2030-02-01T00:00:00Z', embedding_status: 'ready', created_at: '2030-01-01T00:00:00Z', updated_at: '2030-02-01T00:00:00Z' }]
        : [{ id: 'post-1', slug: 'gentle-rest', title: 'Gentle Rest', excerpt: 'A pause.', body_markdown: 'A paragraph.', cover_image_url: null, published_at: '2030-02-01T00:00:00Z' }]
      return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } })
    })

    const adminPosts = await service.getAdminBlogPosts()
    const publicPosts = await service.getPublishedBlogPosts()
    const publicPost = await service.getPublishedBlogPost('gentle-rest')

    expect(adminPosts[0].embedding_status).toBe('ready')
    expect(publicPosts[0].slug).toBe('gentle-rest')
    expect(publicPost?.body_markdown).toBe('A paragraph.')
    expect(requests).toHaveLength(3)
    expect(requests[0].searchParams.get('select')).toContain('embedding_status')
    expect(requests[1].searchParams.get('status')).toBe('eq.published')
    expect(requests[2].searchParams.get('slug')).toBe('eq.gentle-rest')
    expect(requests.every((url) => url.pathname.endsWith('/blog_posts'))).toBe(true)
  })

  it('saves through the admin RPC and invokes the protected paragraph embedding function', async () => {
    const requests: Array<{ url: URL; body: string }> = []
    const service = serviceWithFetch(async (input, init) => {
      const request = input instanceof Request ? input : new Request(input, init)
      const url = new URL(request.url)
      requests.push({ url, body: await request.clone().text() })
      if (url.pathname.endsWith('/rpc/admin_save_blog_post')) {
        return new Response(JSON.stringify('post-1'), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return new Response(JSON.stringify({ error: 'OpenAI is not configured.' }), { status: 502, headers: { 'content-type': 'application/json' } })
    })

    const result = await service.saveAdminBlogPost({
      id: null, title: 'Gentle Rest', slug: 'gentle-rest', excerpt: 'A pause.',
      body_markdown: 'One paragraph.', cover_image_url: '', status: 'published',
    })

    expect(result).toEqual({ id: 'post-1', embeddingError: 'OpenAI is not configured.' })
    expect(requests.map(({ url }) => url.pathname)).toEqual([
      '/rest/v1/rpc/admin_save_blog_post', '/functions/v1/embed-blog-post',
    ])
    expect(JSON.parse(requests[0].body)).toMatchObject({ requested_status: 'published', requested_slug: 'gentle-rest' })
    expect(JSON.parse(requests[1].body)).toEqual({ post_id: 'post-1' })
  })

  it('returns a useful error when a blog save RPC fails', async () => {
    const service = serviceWithFetch(async () => new Response(JSON.stringify({ message: 'Slug already exists.' }), {
      status: 409, headers: { 'content-type': 'application/json' },
    }))
    await expect(service.saveAdminBlogPost({
      id: null, title: 'Rest', slug: 'rest', excerpt: '', body_markdown: 'Paragraph.', cover_image_url: '', status: 'draft',
    })).rejects.toMatchObject({ message: 'Slug already exists.' })
  })
})

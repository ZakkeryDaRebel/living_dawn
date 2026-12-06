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
})

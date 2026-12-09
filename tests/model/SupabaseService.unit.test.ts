/** @jest-environment jsdom */
import { FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js'
import { SupabaseService } from '../../src/model/SupabaseService'

type QueryResult = { data?: unknown; error?: unknown }

function makeService(options: {
  results?: Record<string, QueryResult>
  singles?: Record<string, QueryResult>
  auth?: Record<string, jest.Mock>
  rpcResult?: QueryResult
  rpcResults?: Record<string, QueryResult>
  functionResult?: QueryResult
  storageUploadError?: unknown
  storageRemoveError?: unknown
} = {}) {
  const calls: Array<{ table: string; method: string; args: unknown[] }> = []
  const queryResult = (table: string) => options.results?.[table] ?? { data: [], error: null }
  const storageBucket = {
    getPublicUrl: jest.fn((path: string) => ({ data: { publicUrl: `https://storage.example.test/${path}` } })),
    upload: jest.fn().mockResolvedValue({ error: options.storageUploadError ?? null }),
    remove: jest.fn().mockResolvedValue({ error: options.storageRemoveError ?? null }),
  }
  const client = {
    auth: {
      getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: null }),
      getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null }),
      onAuthStateChange: jest.fn((callback) => {
        callback('SIGNED_IN', { user: { email: 'person@example.test' } })
        return { data: { subscription: { unsubscribe: jest.fn() } } }
      }),
      signUp: jest.fn().mockResolvedValue({ data: { session: null }, error: null }),
      signInWithPassword: jest.fn().mockResolvedValue({ error: null }),
      signInWithOAuth: jest.fn().mockResolvedValue({ error: null }),
      signInWithOtp: jest.fn().mockResolvedValue({ error: null }),
      resetPasswordForEmail: jest.fn().mockResolvedValue({ error: null }),
      updateUser: jest.fn().mockResolvedValue({ error: null }),
      signOut: jest.fn().mockResolvedValue({ error: null }),
      ...options.auth,
    },
    from: jest.fn((table: string) => {
      const result = queryResult(table)
      let selection = ''
      const builder: Record<string, unknown> = {}
      for (const method of ['select', 'eq', 'neq', 'order', 'gte', 'not', 'lte', 'in', 'insert', 'update', 'delete']) {
        builder[method] = (...args: unknown[]) => {
          calls.push({ table, method, args })
          if (method === 'select') selection = String(args[0] ?? '')
          return builder
        }
      }
      builder.maybeSingle = jest.fn(() => Promise.resolve(result))
      builder.single = jest.fn(() => Promise.resolve(options.singles?.[selection] ?? { data: { id: 'created-service' }, error: null }))
      builder.then = (resolve: (value: QueryResult) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve(result).then(resolve, reject)
      return builder
    }),
    rpc: jest.fn().mockImplementation((name: string) => Promise.resolve(options.rpcResults?.[name] ?? options.rpcResult ?? { data: [], error: null })),
    storage: { from: jest.fn((bucket: string) => ({
      ...storageBucket,
      getPublicUrl: jest.fn((path: string) => ({ data: { publicUrl: `https://storage.example.test/${bucket}/${path}` } })),
    })) },
    functions: {
      invoke: jest.fn().mockResolvedValue(options.functionResult ?? { data: { message: 'Account deleted.' }, error: null }),
    },
  }
  return { service: new SupabaseService(client as unknown as SupabaseClient), client, calls, storageBucket }
}

describe('SupabaseService unit behavior', () => {
  it('exposes the current email, forwards auth changes, and unsubscribes', async () => {
    const unsubscribe = jest.fn()
    const { service, client } = makeService({
      auth: {
        getSession: jest.fn().mockResolvedValue({ data: { session: { user: { email: 'member@example.test' } } }, error: null }),
        onAuthStateChange: jest.fn((callback) => {
          callback('SIGNED_IN', { user: { email: 'member@example.test' } })
          return { data: { subscription: { unsubscribe } } }
        }),
      },
    })
    const callback = jest.fn()

    await expect(service.getCurrentUserEmail()).resolves.toBe('member@example.test')
    const stop = service.onAuthStateChange(callback)
    expect(callback).toHaveBeenCalledWith('SIGNED_IN', 'member@example.test')
    stop()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
    expect(client.auth.onAuthStateChange).toHaveBeenCalledTimes(1)
  })

  it('returns null for a missing email and propagates session errors', async () => {
    const { service } = makeService()
    await expect(service.getCurrentUserEmail()).resolves.toBeNull()
    const failing = makeService({ auth: { getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: new Error('session failed') }) } })
    await expect(failing.service.getCurrentUserEmail()).rejects.toThrow('session failed')
  })

  it('supports registration and every sign-in, recovery, password, and logout operation', async () => {
    const signUp = jest.fn().mockResolvedValueOnce({ data: { session: { access_token: 'x' } }, error: null })
      .mockResolvedValueOnce({ data: { session: null }, error: null })
    const { service, client } = makeService({ auth: { signUp } })

    await expect(service.signUp('New Member', 'new@example.test', 'secret')).resolves.toBe(true)
    await expect(service.signUp('New Member', 'new@example.test', 'secret')).resolves.toBe(false)
    expect(signUp).toHaveBeenCalledWith(expect.objectContaining({
      email: 'new@example.test', password: 'secret',
      options: expect.objectContaining({ data: { full_name: 'New Member' }, emailRedirectTo: window.location.origin }),
    }))
    await service.signIn('member@example.test', 'secret')
    await service.signInWithGoogle()
    await service.sendMagicLink('member@example.test')
    await service.sendPasswordReset('member@example.test')
    await service.updatePassword('new-secret')
    await service.signOut()
    expect(client.auth.signInWithPassword).toHaveBeenCalledWith({ email: 'member@example.test', password: 'secret' })
    expect(client.auth.signInWithOAuth).toHaveBeenCalledWith({ provider: 'google', options: { redirectTo: window.location.origin } })
    expect(client.auth.signInWithOtp).toHaveBeenCalledWith({ email: 'member@example.test', options: { emailRedirectTo: window.location.origin, shouldCreateUser: false } })
    expect(client.auth.resetPasswordForEmail).toHaveBeenCalledWith('member@example.test', { redirectTo: window.location.origin })
    expect(client.auth.updateUser).toHaveBeenCalledWith({ password: 'new-secret' })
    expect(client.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
  })

  it('throws auth errors for registration, sign-in, OAuth, magic links, reset, update, and logout', async () => {
    const failure = new Error('auth rejected')
    for (const method of ['signUp', 'signInWithPassword', 'signInWithOAuth', 'signInWithOtp', 'resetPasswordForEmail', 'updateUser', 'signOut']) {
      const { service } = makeService({ auth: { [method]: jest.fn().mockResolvedValue({ data: { session: null }, error: failure }) } })
      const operation = method === 'signUp' ? service.signUp('Name', 'a@b.test', 'secret')
        : method === 'signInWithPassword' ? service.signIn('a@b.test', 'secret')
          : method === 'signInWithOAuth' ? service.signInWithGoogle()
            : method === 'signInWithOtp' ? service.sendMagicLink('a@b.test')
              : method === 'resetPasswordForEmail' ? service.sendPasswordReset('a@b.test')
                : method === 'updateUser' ? service.updatePassword('secret') : service.signOut()
      await expect(operation).rejects.toBe(failure)
    }
  })

  it('loads public catalogs, handles empty configurations, and surfaces query errors', async () => {
    const serviceRows = [{ id: 's1', coach_id: 'c1', name: 'Yoga', short_description: null, service_type: 'group_class', category: 'yoga_movement', base_price_cents: 1000, currency: 'USD', duration_minutes: 60, service_image_paths: ['s1/yoga.png'] }]
    const sessionRows = [{ id: 'session-1', service_id: 's1', starts_at: '2030-01-01T10:00:00Z', ends_at: '2030-01-01T11:00:00Z', location: null, capacity: 8, status: 'open' }]
    const { service, calls } = makeService({ results: {
      services: { data: serviceRows }, sessions: { data: sessionRows },
      podcast_episodes: { data: [{ id: 'p1', title: 'Episode', description: null, audio_url: 'https://example.test/audio', published_at: '2030-01-01T00:00:00Z', duration_seconds: null }] },
      public_coaches: { data: [{ profile_id: 'c1', full_name: 'Coach', bio: null, credentials: null, specialties: [], profile_image_url: 'https://images.example.test/coach.jpg' }] },
    }, rpcResult: { data: [{ session_id: 'session-1', reserved_seats: 3 }], error: null } })
    const publicService = (await service.getServices())[0]
    expect(publicService.sessions).toEqual([{ ...sessionRows[0], reserved_seats: 3 }])
    expect(publicService.category).toBe('yoga_movement')
    expect(publicService.duration_minutes).toBe(60)
    expect(publicService.photos).toEqual([{ path: 's1/yoga.png', url: 'https://storage.example.test/service-images/s1/yoga.png' }])
    expect((await service.getPublishedPodcasts())[0].title).toBe('Episode')
    const coaches = await service.getActiveCoaches()
    expect(coaches[0].full_name).toBe('Coach')
    expect(coaches[0].profile_image_url).toBe('https://images.example.test/coach.jpg')
    expect(calls.find((call) => call.table === 'public_coaches' && call.method === 'select')?.args[0])
      .toBe('profile_id,full_name,bio,credentials,specialties,profile_image_url')
    expect(calls.some((call) => call.table === 'podcast_episodes' && call.method === 'lte')).toBe(true)

    const failing = makeService({ results: { services: { data: null, error: new Error('catalog failed') } } })
    await expect(failing.service.getServices()).rejects.toThrow('catalog failed')
    const podcastFailure = makeService({ results: { podcast_episodes: { data: null, error: new Error('podcasts failed') } } })
    await expect(podcastFailure.service.getPublishedPodcasts()).rejects.toThrow('podcasts failed')
    const coachFailure = makeService({ results: { public_coaches: { data: null, error: new Error('coaches failed') } } })
    await expect(coachFailure.service.getActiveCoaches()).rejects.toThrow('coaches failed')
  })

  it('loads only the published content blocks for the requested page', async () => {
    const blocks = [{ id: 'block-1', page_key: 'home', content_key: 'home-hero', section_key: 'hero', eyebrow: null, accent_text: null, title: 'Welcome', body: 'A published welcome.', sort_order: 10 }]
    const { service, calls } = makeService({ results: { site_content: { data: blocks } } })

    await expect(service.getPublishedSiteContent('home')).resolves.toEqual(blocks)
    expect(calls.filter((call) => call.table === 'site_content')).toEqual(expect.arrayContaining([
      { table: 'site_content', method: 'select', args: ['id,page_key,content_key,section_key,eyebrow,accent_text,title,body,sort_order'] },
      { table: 'site_content', method: 'eq', args: ['page_key', 'home'] },
      { table: 'site_content', method: 'eq', args: ['is_published', true] },
      { table: 'site_content', method: 'order', args: ['sort_order'] },
    ]))

    const failing = makeService({ results: { site_content: { data: null, error: new Error('content unavailable') } } })
    await expect(failing.service.getPublishedSiteContent('home')).rejects.toThrow('content unavailable')
  })

  it('checks coach and admin access, manager options, and dashboard with and without sessions', async () => {
    const session = { user: { id: 'coach-1', email: 'coach@example.test' } }
    const { service, client } = makeService({
      auth: { getSession: jest.fn().mockResolvedValue({ data: { session }, error: null }) },
      results: {
        coaches: { data: { profile_id: 'coach-1', is_active: true } },
        admin_users: { data: { profile_id: 'coach-1' } },
        services: { data: [{ id: 's1', coach_id: 'coach-1', name: 'Yoga' }] },
        coach_weekly_availability: { data: [{ id: 'w1', day_of_week: 1 }] },
        coach_availability_overrides: { data: [{ id: 'o1', local_date: '2030-01-01' }] },
        sessions: { data: [{ id: 'session-1', service_id: 's1' }] },
      },
      rpcResult: { data: [{ profile_id: 'coach-1', full_name: 'Coach' }], error: null },
    })
    await expect(service.getManagerAccess()).resolves.toEqual({ userId: 'coach-1', coachId: 'coach-1', isCoach: true, isAdmin: true })
    await expect(service.getManagerCoachOptions()).resolves.toEqual([{ profile_id: 'coach-1', full_name: 'Coach' }])
    const dashboard = await service.getManagerDashboard('coach-1')
    expect(dashboard.services[0].sessions).toEqual([{ id: 'session-1', service_id: 's1' }])
    expect(dashboard.weeklyAvailability).toHaveLength(1)
    expect(client.rpc).toHaveBeenCalledWith('list_managed_coaches')

    const empty = makeService({ results: {
      services: { data: [] }, coach_weekly_availability: { data: [] }, coach_availability_overrides: { data: [] },
    } })
    expect((await empty.service.getManagerDashboard('coach-empty')).sessions).toEqual([])
    const anonymous = makeService()
    expect(await anonymous.service.getManagerAccess()).toEqual({ userId: null, coachId: null, isCoach: false, isAdmin: false })
  })

  it('propagates role, RPC, and dashboard query failures', async () => {
    const signedIn = { user: { id: 'coach-1' } }
    const accessFailure = makeService({ auth: { getSession: jest.fn().mockResolvedValue({ data: { session: signedIn }, error: null }) }, results: { coaches: { data: null, error: new Error('role query failed') } } })
    await expect(accessFailure.service.getManagerAccess()).rejects.toThrow('role query failed')
    const rpcFailure = makeService({ rpcResult: { data: null, error: new Error('rpc failed') } })
    await expect(rpcFailure.service.getManagerCoachOptions()).rejects.toThrow('rpc failed')
    for (const table of ['services', 'coach_weekly_availability', 'coach_availability_overrides']) {
      const failed = makeService({ results: { [table]: { data: null, error: new Error(`${table} failed`) } } })
      await expect(failed.service.getManagerDashboard('coach-1')).rejects.toThrow(`${table} failed`)
    }
    const sessionFailure = makeService({ results: { services: { data: [{ id: 's1' }] }, coach_weekly_availability: { data: [] }, coach_availability_overrides: { data: [] }, sessions: { data: null, error: new Error('sessions failed') } } })
    await expect(sessionFailure.service.getManagerDashboard('coach-1')).rejects.toThrow('sessions failed')
  })

  it('writes and removes all management records and skips empty override inserts', async () => {
    const { service, calls } = makeService()
    await expect(service.createManagedService('coach-1', { name: 'Yoga', short_description: null, service_type: 'group_class', category: 'yoga_movement', base_price_cents: 1000, currency: 'USD', duration_minutes: 60, is_published: true, is_active: true })).resolves.toBe('created-service')
    await service.updateManagedService('s1', { name: 'Updated' })
    await service.createManagedSession({ service_id: 's1', starts_at: '2030-01-01T10:00:00Z', ends_at: '2030-01-01T11:00:00Z', location: null, capacity: 8 })
    await service.updateManagedSession('session-1', { status: 'cancelled' })
    await service.createWeeklyAvailability({ coach_id: 'coach-1', day_of_week: 1, start_local_time: '09:00', end_local_time: '17:00', time_zone: 'America/Denver', effective_from: '2030-01-01', effective_until: null, is_active: true })
    await service.updateWeeklyAvailability('w1', { is_active: false })
    await service.deleteWeeklyAvailability('w1')
    await service.createAvailabilityOverrides([])
    await service.createAvailabilityOverrides([{ coach_id: 'coach-1', local_date: '2030-01-01', override_type: 'day_off', start_local_time: null, end_local_time: null }])
    await service.deleteAvailabilityOverride('o1')
    expect(calls.map((call) => `${call.table}:${call.method}`)).toEqual(expect.arrayContaining([
      'services:insert', 'services:update', 'sessions:insert', 'sessions:update',
      'coach_weekly_availability:insert', 'coach_weekly_availability:update', 'coach_weekly_availability:delete',
      'coach_availability_overrides:insert', 'coach_availability_overrides:delete',
    ]))
    expect(calls.filter((call) => call.table === 'coach_availability_overrides' && call.method === 'insert')).toHaveLength(1)
  })

  it('reserves only after authentication and forwards optional attendees and payment method', async () => {
    const signedIn = makeService({ auth: { getSession: jest.fn().mockResolvedValue({ data: { session: { user: { id: 'u1' } } }, error: null }) } })
    await signedIn.service.reserveSession('session-1', 2, 'stripe_card')
    expect(signedIn.client.rpc).toHaveBeenCalledWith('reserve_booking', {
      requested_session_id: 'session-1', requested_extra_attendees: 2, requested_method: 'stripe_card',
    })
    const rpcError = makeService({ auth: { getSession: jest.fn().mockResolvedValue({ data: { session: { user: { id: 'u1' } } }, error: null }) }, rpcResult: { data: null, error: new Error('booking failed') } })
    await expect(rpcError.service.reserveSession('session-1')).rejects.toThrow('booking failed')
  })

  it('cancels bookings through the owner-checked RPC and deletes accounts through the Edge Function', async () => {
    const { service, client } = makeService()
    await service.cancelMyBooking('booking-1')
    expect(client.rpc).toHaveBeenCalledWith('cancel_my_booking', { requested_booking_id: 'booking-1' })
    await service.deleteMyAccount('I agree to delete my account customer.talia@livingdawn.test')
    expect(client.functions.invoke).toHaveBeenCalledWith('delete-account', {
      body: { confirmation: 'I agree to delete my account customer.talia@livingdawn.test' },
    })
    expect(client.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })

    const cancellationFailure = makeService({ rpcResult: { data: null, error: new Error('booking unavailable') } })
    await expect(cancellationFailure.service.cancelMyBooking('booking-1')).rejects.toThrow('booking unavailable')
    const deletionFailure = makeService({ functionResult: { data: null, error: new Error('confirmation failed') } })
    await expect(deletionFailure.service.deleteMyAccount('wrong confirmation')).rejects.toThrow('confirmation failed')
    expect(deletionFailure.client.auth.signOut).not.toHaveBeenCalled()
    const edgeResponseFailure = makeService({ functionResult: {
      data: null,
      error: new FunctionsHttpError({
        json: jest.fn().mockResolvedValue({ error: 'Coach accounts must be transferred first.' }),
      } as unknown as Response),
    } })
    await expect(edgeResponseFailure.service.deleteMyAccount('confirmation')).rejects.toThrow('Coach accounts must be transferred first.')
  })

  it('loads account profile and bookings, including anonymous and missing-profile cases', async () => {
    const signedIn = makeService({
      auth: { getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null }) },
      results: {
        profiles: { data: { full_name: 'Taylor', phone: null, booking_notifications_enabled: true, email_list_enabled: false } },
        coaches: { data: null },
        bookings: { data: [{ id: 'b1' }] },
      },
    })
    await expect(signedIn.service.getMyAccountProfile()).resolves.toEqual({
      user_id: 'user-1', full_name: 'Taylor', phone: null,
      booking_notifications_enabled: true, email_list_enabled: false,
      is_coach: false, profile_image_url: null,
    })
    await expect(signedIn.service.getMyBookings()).resolves.toEqual([{ id: 'b1' }])

    const coach = makeService({
      results: {
        profiles: { data: { full_name: null, phone: '555-0100', booking_notifications_enabled: 0, email_list_enabled: 1 } },
        coaches: { data: { profile_image_url: 'https://images.test/coach.png' } },
      },
    })
    await expect(coach.service.getMyAccountProfile()).resolves.toMatchObject({
      full_name: '', booking_notifications_enabled: false, email_list_enabled: true,
      is_coach: true, profile_image_url: 'https://images.test/coach.png',
    })
    const anonymous = makeService({ auth: { getUser: jest.fn().mockResolvedValue({ data: { user: null }, error: null }) } })
    await expect(anonymous.service.getMyAccountProfile()).resolves.toBeNull()
    const noProfile = makeService({ results: { profiles: { data: null }, coaches: { data: null } } })
    await expect(noProfile.service.getMyAccountProfile()).resolves.toBeNull()
    const authFailure = makeService({ auth: { getUser: jest.fn().mockResolvedValue({ data: { user: null }, error: new Error('user lookup failed') }) } })
    await expect(authFailure.service.getMyAccountProfile()).rejects.toThrow('user lookup failed')
    const profileFailure = makeService({ results: { profiles: { data: null, error: new Error('profile lookup failed') } } })
    await expect(profileFailure.service.getMyAccountProfile()).rejects.toThrow('profile lookup failed')
    const coachFailure = makeService({ results: { profiles: { data: { full_name: 'Taylor' } }, coaches: { data: null, error: new Error('coach lookup failed') } } })
    await expect(coachFailure.service.getMyAccountProfile()).rejects.toThrow('coach lookup failed')
    const bookingFailure = makeService({ results: { bookings: { data: null, error: new Error('booking lookup failed') } } })
    await expect(bookingFailure.service.getMyBookings()).rejects.toThrow('booking lookup failed')
  })

  it('updates account preferences and supports coach portrait upload, replacement, and removal', async () => {
    const uploaded = makeService({
      results: {
        profiles: { data: { full_name: 'Coach', phone: null, booking_notifications_enabled: false, email_list_enabled: false } },
        coaches: { data: { profile_image_url: 'https://project.supabase.co/storage/v1/object/public/coach-portraits/user-1/old.png' } },
      },
    })
    const settings = { full_name: 'Coach Name', phone: '555-0100', booking_notifications_enabled: true, email_list_enabled: true }
    await uploaded.service.updateMyAccountSettings(settings)
    expect(uploaded.client.rpc).toHaveBeenCalledWith('update_my_account_settings', {
      requested_full_name: 'Coach Name', requested_phone: '555-0100',
      requested_booking_notifications_enabled: true, requested_email_list_enabled: true,
    })
    await uploaded.service.uploadMyCoachProfilePhoto(new File(['image'], 'coach.png', { type: 'image/png' }))
    expect(uploaded.client.rpc).toHaveBeenCalledWith('update_my_coach_profile_photo', { requested_photo_url: expect.stringContaining('/coach-portraits/user-1/') })
    await uploaded.service.removeMyCoachProfilePhoto()
    expect(uploaded.client.rpc).toHaveBeenLastCalledWith('update_my_coach_profile_photo', { requested_photo_url: null })

    const noUser = makeService({ auth: { getUser: jest.fn().mockResolvedValue({ data: { user: null }, error: null }) } })
    await expect(noUser.service.uploadMyCoachProfilePhoto(new File(['x'], 'x.png', { type: 'image/png' }))).rejects.toThrow('Sign in to change your coach profile photo.')
    await expect(noUser.service.removeMyCoachProfilePhoto()).rejects.toThrow('Sign in to change your coach profile photo.')
    const badType = makeService()
    await expect(badType.service.uploadMyCoachProfilePhoto(new File(['x'], 'x.gif', { type: 'image/gif' }))).rejects.toThrow('Choose a JPEG, PNG, or WebP profile photo.')
    const tooLarge = makeService()
    await expect(tooLarge.service.uploadMyCoachProfilePhoto(new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' }))).rejects.toThrow('10 MB or smaller')
    const notCoach = makeService({ results: { profiles: { data: { full_name: 'Member' } }, coaches: { data: null } } })
    await expect(notCoach.service.uploadMyCoachProfilePhoto(new File(['x'], 'x.png', { type: 'image/png' }))).rejects.toThrow('Only coaches can change a coach profile photo.')
    await expect(notCoach.service.removeMyCoachProfilePhoto()).rejects.toThrow('Only coaches can change a coach profile photo.')
  })

  it('cleans up failed portrait updates and ignores stale external portrait URLs', async () => {
    const results = {
      profiles: { data: { full_name: 'Coach' } },
      coaches: { data: { profile_image_url: 'https://external.test/coach.jpg' } },
    }
    const updateFailure = makeService({ results, rpcResults: { update_my_coach_profile_photo: { data: null, error: new Error('photo update failed') } } })
    await expect(updateFailure.service.uploadMyCoachProfilePhoto(new File(['x'], 'x.png', { type: 'image/png' }))).rejects.toThrow('photo update failed')
    await expect(updateFailure.service.removeMyCoachProfilePhoto()).rejects.toThrow('photo update failed')
    const authFailure = makeService({ auth: { getUser: jest.fn().mockResolvedValue({ data: { user: null }, error: new Error('auth failed') }) } })
    await expect(authFailure.service.removeMyCoachProfilePhoto()).rejects.toThrow('auth failed')
    const settingsFailure = makeService({ rpcResults: { update_my_account_settings: { data: null, error: new Error('settings failed') } } })
    await expect(settingsFailure.service.updateMyAccountSettings({ full_name: 'A', phone: null, booking_notifications_enabled: false, email_list_enabled: false })).rejects.toThrow('settings failed')
  })

  it('subscribes and removes realtime availability channels', () => {
    const channel = { on: jest.fn().mockReturnThis(), subscribe: jest.fn().mockReturnThis() }
    const client = makeService().client as unknown as Record<string, jest.Mock>
    client.channel = jest.fn().mockReturnValue(channel)
    client.removeChannel = jest.fn().mockResolvedValue(undefined)
    const service = new SupabaseService(client as unknown as SupabaseClient)
    const callback = jest.fn()
    const stop = service.onSessionAvailabilityChange(callback)
    expect(channel.on).toHaveBeenCalledWith('postgres_changes', expect.objectContaining({ table: 'sessions', event: '*' }), expect.any(Function))
    const onChange = channel.on.mock.calls[0][2] as () => void
    onChange()
    expect(callback).toHaveBeenCalledTimes(1)
    stop()
    expect(client.removeChannel).toHaveBeenCalledWith(channel)
  })

  it('uploads and removes service photos with limits, missing-path checks, and storage errors', async () => {
    const row = { service_image_paths: ['service-1/old.png'] }
    const happy = makeService({ singles: { service_image_paths: { data: row, error: null } } })
    const photo = new File(['image'], 'image.png', { type: 'image/png' })
    await happy.service.uploadManagedServiceImages('service-1', [photo])
    expect(happy.storageBucket.upload).toHaveBeenCalledWith(expect.stringMatching(/^service-1\//), photo, { contentType: 'image/png', upsert: false })
    await happy.service.deleteManagedServiceImage('service-1', 'service-1/old.png')
    expect(happy.storageBucket.remove).toHaveBeenCalledWith(['service-1/old.png'])

    const atLimit = makeService({ singles: { service_image_paths: { data: { service_image_paths: Array(8).fill('old') }, error: null } } })
    await expect(atLimit.service.uploadManagedServiceImages('service-1', [photo])).rejects.toThrow('up to 8 photos')
    const missing = makeService({ singles: { service_image_paths: { data: row, error: null } } })
    await expect(missing.service.deleteManagedServiceImage('service-1', 'other/photo.png')).rejects.toThrow('not attached to this service')
    const readFailure = makeService({ singles: { service_image_paths: { data: null, error: new Error('image list unavailable') } } })
    await expect(readFailure.service.deleteManagedServiceImage('service-1', 'x')).rejects.toThrow('image list unavailable')

    const uploadFailure = makeService({ singles: { service_image_paths: { data: row, error: null } }, storageUploadError: new Error('storage offline') })
    await expect(uploadFailure.service.uploadManagedServiceImages('service-1', [photo])).rejects.toThrow('storage offline')
    const removeFailure = makeService({ singles: { service_image_paths: { data: row, error: null } }, storageRemoveError: new Error('storage remove offline') })
    await expect(removeFailure.service.deleteManagedServiceImage('service-1', 'service-1/old.png')).rejects.toThrow('storage remove offline')
  })

  it('invokes the website-only RAG function and validates its response shape', async () => {
    const validAnswer = { answer: 'A published answer [1].', sources: [{ title: 'A service', url: '/#offerings', type: 'service' }], fallback: false }
    const valid = makeService({ functionResult: { data: validAnswer, error: null } })
    await expect(valid.service.askLivingDawn('What is offered?')).resolves.toEqual(validAnswer)
    expect(valid.client.functions.invoke).toHaveBeenCalledWith('ask-living-dawn', { body: { question: 'What is offered?' } })

    const failed = makeService({ functionResult: { data: null, error: new Error('function offline') } })
    await expect(failed.service.askLivingDawn('What is offered?')).rejects.toThrow('function offline')
    const malformed = makeService({ functionResult: { data: { answer: 1, sources: [], fallback: false }, error: null } })
    await expect(malformed.service.askLivingDawn('What is offered?')).rejects.toThrow('unexpected answer')
  })
})

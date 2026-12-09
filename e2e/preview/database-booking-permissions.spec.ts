import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { expect, test } from '@playwright/test'

const supabaseUrl = process.env.SUPABASE_URL!
const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY!
const firstCustomerEmail = process.env.PW_CUSTOMER_EMAIL!
const firstCustomerPassword = process.env.PW_CUSTOMER_PASSWORD!
const coachEmail = process.env.PW_COACH_EMAIL!
const coachPassword = process.env.PW_COACH_PASSWORD!
const secondCustomerEmail = process.env.PW_SECOND_CUSTOMER_EMAIL
const secondCustomerPassword = process.env.PW_SECOND_CUSTOMER_PASSWORD
const adminEmail = process.env.PW_ADMIN_EMAIL
const adminPassword = process.env.PW_ADMIN_PASSWORD
const expiredHoldSessionId = '20000000-0000-4000-8000-000000000007'
const cancelledSeedSessionId = '20000000-0000-4000-8000-000000000005'

type TestClient = { client: SupabaseClient; userId: string }

function createAnonymousClient(): SupabaseClient {
  return createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

async function signIn(email: string, password: string): Promise<TestClient> {
  const client = createAnonymousClient()
  const { data, error } = await client.auth.signInWithPassword({ email, password })
  expect(error, 'development test account must be able to sign in').toBeNull()
  expect(data.user).not.toBeNull()
  return { client, userId: data.user!.id }
}

async function findCoachGroupService(client: SupabaseClient, coachId: string): Promise<string> {
  const { data, error } = await client
    .from('services')
    .select('id')
    .eq('coach_id', coachId)
    .eq('service_type', 'group_class')
    .eq('is_active', true)
    .eq('is_published', true)
    .limit(1)
    .single()
  expect(error, 'development coach must have an active public group service').toBeNull()
  return data!.id as string
}

async function createTestSession(client: SupabaseClient, serviceId: string, capacity: number, status = 'open'): Promise<string> {
  const startsAt = new Date(Date.now() + (370 + Math.floor(Math.random() * 400)) * 24 * 60 * 60 * 1000)
  startsAt.setUTCHours(18, Math.floor(Math.random() * 60), 0, 0)
  const endsAt = new Date(startsAt.getTime() + 60 * 60 * 1000)
  const { data, error } = await client
    .from('sessions')
    .insert({
      service_id: serviceId,
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
      location: 'Development test fixture',
      capacity,
      status,
    })
    .select('id')
    .single()
  expect(error, 'coach should be able to create an isolated development session').toBeNull()
  return data!.id as string
}

async function reserve(client: SupabaseClient, sessionId: string) {
  return client.rpc('reserve_booking', {
    requested_session_id: sessionId,
    requested_extra_attendees: 0,
    requested_method: 'cash',
  })
}

async function cleanSession(
  coach: SupabaseClient,
  sessionId: string | undefined,
  reservations: Array<{ client: SupabaseClient; bookingId?: string }>,
) {
  for (const reservation of reservations) {
    if (reservation.bookingId) {
      await reservation.client.rpc('cancel_my_booking', { requested_booking_id: reservation.bookingId })
    }
  }
  if (sessionId) await coach.from('sessions').update({ status: 'cancelled' }).eq('id', sessionId)
}

test('customer reads only their own account and bookings and cannot assign a role', async () => {
  const { client, userId } = await signIn(firstCustomerEmail, firstCustomerPassword)

  const { data: ownProfile, error: ownProfileError } = await client.from('profiles').select('id').eq('id', userId).single()
  expect(ownProfileError).toBeNull()
  expect(ownProfile?.id).toBe(userId)

  const { data: otherProfiles, error: otherProfilesError } = await client.from('profiles').select('id').neq('id', userId)
  expect(otherProfilesError).toBeNull()
  expect(otherProfiles).toEqual([])

  const { data: visibleBookings, error: bookingsError } = await client.from('bookings').select('id,customer_id')
  expect(bookingsError).toBeNull()
  expect(visibleBookings?.length).toBeGreaterThan(0)
  expect(visibleBookings?.every((booking) => booking.customer_id === userId)).toBe(true)

  const { data: adminCall, error: adminError } = await client.rpc('get_admin_user_roles')
  expect(adminCall).toBeNull()
  expect(adminError?.code).toBe('42501')

  const { error: coachRoleError } = await client.from('coaches').insert({ profile_id: userId })
  expect(coachRoleError?.code).toBe('42501')
  const { error: adminRoleError } = await client.from('admin_users').insert({ profile_id: userId })
  expect(adminRoleError?.code).toBe('42501')
})

test('coach can read their own profile and services but cannot edit another coach service or use admin reports', async () => {
  const { client, userId } = await signIn(coachEmail, coachPassword)

  const { data: ownCoach, error: ownCoachError } = await client.from('coaches').select('profile_id,bio,credentials,specialties').eq('profile_id', userId).single()
  expect(ownCoachError).toBeNull()
  expect(ownCoach?.profile_id).toBe(userId)

  const { data: ownServices, error: ownServicesError } = await client.from('services').select('id').eq('coach_id', userId)
  expect(ownServicesError).toBeNull()
  expect(ownServices?.length).toBeGreaterThan(0)

  const { data: otherServices, error: otherServicesError } = await client
    .from('services')
    .select('id,name,short_description,coach_id')
    .neq('coach_id', userId)
    .eq('is_published', true)
    .eq('is_active', true)
    .limit(1)
  expect(otherServicesError).toBeNull()
  expect(otherServices?.length).toBeGreaterThan(0)
  const otherService = otherServices![0]
  const { data: updateRows, error: updateError } = await client
    .from('services')
    .update({ short_description: 'Unauthorized development test edit' })
    .eq('id', otherService.id)
    .select('id')
  expect(updateError?.code ?? null).toBeNull()
  expect(updateRows).toEqual([])

  const { data: unchangedService } = await client.from('services').select('short_description').eq('id', otherService.id).single()
  expect(unchangedService?.short_description).toBe(otherService.short_description)
  const { data: adminCall, error: adminError } = await client.rpc('get_admin_user_roles')
  expect(adminCall).toBeNull()
  expect(adminError?.code).toBe('42501')
})

test('admin can read the limited user-role report and business metrics, but not customer profiles', async () => {
  test.skip(!adminEmail || !adminPassword, 'Set PW_ADMIN_EMAIL and PW_ADMIN_PASSWORD in ignored development test config to run admin permission checks.')
  const { client, userId } = await signIn(adminEmail!, adminPassword!)

  const { data: users, error: usersError } = await client.rpc('get_admin_user_roles')
  expect(usersError).toBeNull()
  expect(users?.some((row) => row.user_id === userId && row.role === 'Admin')).toBe(true)
  expect(Object.keys(users![0]).sort()).toEqual(['full_name', 'role', 'user_id'])

  const { data: metrics, error: metricsError } = await client.rpc('get_admin_dashboard_metrics')
  expect(metricsError).toBeNull()
  expect(metrics).not.toBeNull()

  const { data: otherProfiles, error: profilesError } = await client.from('profiles').select('id').neq('id', userId)
  expect(profilesError).toBeNull()
  expect(otherProfiles).toEqual([])
})

test('customer can book an available session and a second active attempt is rejected', async () => {
  const [customer, coach] = await Promise.all([
    signIn(firstCustomerEmail, firstCustomerPassword),
    signIn(coachEmail, coachPassword),
  ])
  const serviceId = await findCoachGroupService(coach.client, coach.userId)
  let sessionId: string | undefined
  const reservations: Array<{ client: SupabaseClient; bookingId?: string }> = [{ client: customer.client }]

  try {
    sessionId = await createTestSession(coach.client, serviceId, 2)
    const firstAttempt = await reserve(customer.client, sessionId)
    expect(firstAttempt.error).toBeNull()
    expect(firstAttempt.data).toBeTruthy()
    reservations[0].bookingId = firstAttempt.data!

    const duplicateAttempt = await reserve(customer.client, sessionId)
    expect(duplicateAttempt.data).toBeNull()
    expect(duplicateAttempt.error?.code).toBe('23505')

    const { data: ownBooking, error } = await customer.client.from('bookings').select('id,status').eq('id', firstAttempt.data!).single()
    expect(error).toBeNull()
    expect(ownBooking?.status).toBe('confirmed')
  } finally {
    await cleanSession(coach.client, sessionId, reservations)
  }
})

test('expired pending holds release the last seat', async () => {
  const customer = await signIn(firstCustomerEmail, firstCustomerPassword)
  const anon = createAnonymousClient()
  let expiredFixtureBooking: string | undefined
  try {
    const { data: availability, error: availabilityError } = await anon.rpc('get_public_session_availability')
    expect(availabilityError).toBeNull()
    const expiredFixture = availability?.find((row) => row.session_id === expiredHoldSessionId)
    test.skip(!expiredFixture, 'Rerun supabase/development_seed.sql in the development project to add the expired-hold fixture.')
    expect(expiredFixture?.reserved_seats).toBe(0)

    const reservation = await reserve(customer.client, expiredHoldSessionId)
    expect(reservation.error).toBeNull()
    expect(reservation.data).toBeTruthy()
    expiredFixtureBooking = reservation.data!

    const cancelledAttempt = await reserve(customer.client, cancelledSeedSessionId)
    expect(cancelledAttempt.data).toBeNull()
    expect(cancelledAttempt.error?.code).toBe('23514')
  } finally {
    if (expiredFixtureBooking) {
      await customer.client.rpc('cancel_my_booking', { requested_booking_id: expiredFixtureBooking })
    }
  }
})

test('cancelled sessions reject reservations', async () => {
  const customer = await signIn(firstCustomerEmail, firstCustomerPassword)
  const cancelledAttempt = await reserve(customer.client, cancelledSeedSessionId)
  expect(cancelledAttempt.data).toBeNull()
  expect(cancelledAttempt.error?.code).toBe('23514')
})

test('a full session rejects a second customer', async () => {
  test.skip(!secondCustomerEmail || !secondCustomerPassword, 'Set PW_SECOND_CUSTOMER_EMAIL and PW_SECOND_CUSTOMER_PASSWORD in ignored development test config to run full-session checks.')
  const [firstCustomer, secondCustomer, coach] = await Promise.all([
    signIn(firstCustomerEmail, firstCustomerPassword),
    signIn(secondCustomerEmail!, secondCustomerPassword!),
    signIn(coachEmail, coachPassword),
  ])
  const serviceId = await findCoachGroupService(coach.client, coach.userId)
  let sessionId: string | undefined
  const reservations: Array<{ client: SupabaseClient; bookingId?: string }> = [
    { client: firstCustomer.client },
    { client: secondCustomer.client },
  ]
  try {
    sessionId = await createTestSession(coach.client, serviceId, 1)
    const firstAttempt = await reserve(firstCustomer.client, sessionId)
    expect(firstAttempt.error).toBeNull()
    reservations[0].bookingId = firstAttempt.data!

    const secondAttempt = await reserve(secondCustomer.client, sessionId)
    expect(secondAttempt.data).toBeNull()
    expect(secondAttempt.error?.code).toBe('23514')
  } finally {
    await cleanSession(coach.client, sessionId, reservations)
  }
})

test('two customers racing for the final seat produce exactly one booking', async () => {
  test.skip(!secondCustomerEmail || !secondCustomerPassword, 'Set PW_SECOND_CUSTOMER_EMAIL and PW_SECOND_CUSTOMER_PASSWORD in ignored development test config to run concurrent booking checks.')
  const [firstCustomer, secondCustomer, coach] = await Promise.all([
    signIn(firstCustomerEmail, firstCustomerPassword),
    signIn(secondCustomerEmail!, secondCustomerPassword!),
    signIn(coachEmail, coachPassword),
  ])
  const serviceId = await findCoachGroupService(coach.client, coach.userId)
  let sessionId: string | undefined
  const reservations: Array<{ client: SupabaseClient; bookingId?: string }> = [
    { client: firstCustomer.client },
    { client: secondCustomer.client },
  ]
  try {
    sessionId = await createTestSession(coach.client, serviceId, 1)
    const [firstAttempt, secondAttempt] = await Promise.all([
      reserve(firstCustomer.client, sessionId),
      reserve(secondCustomer.client, sessionId),
    ])
    const attempts = [firstAttempt, secondAttempt]
    const successful = attempts.filter((attempt) => !attempt.error && attempt.data)
    const rejected = attempts.filter((attempt) => attempt.error)
    expect(successful).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    const winnerIndex = attempts.indexOf(successful[0])
    reservations[winnerIndex].bookingId = successful[0].data!
  } finally {
    await cleanSession(coach.client, sessionId, reservations)
  }
})

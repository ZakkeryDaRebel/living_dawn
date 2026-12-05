import { anything, deepEqual, instance, mock, verify, when } from 'ts-mockito'
import { AppPresenter } from '../../src/presenter/AppPresenter'
import type { AppView } from '../../src/presenter/AppPresenter'
import { ManagementPresenter } from '../../src/presenter/ManagementPresenter'
import type { AvailabilityOverrideFormInput, ManagementPageView, ServiceFormInput, SessionFormInput, WeeklyHoursFormInput } from '../../src/presenter/ManagementPresenter'
import type { SupabaseService } from '../../src/model/SupabaseService'
import { emptyManagerDashboard, emptyUserInfo, type ManagerAccess } from '../../src/model/types'

const anonymousAccess: ManagerAccess = { userId: null, coachId: null, isCoach: false, isAdmin: false }

describe('AppPresenter for an anonymous visitor', () => {
  it('caches configuration and publishes signed-out state without coach or admin access', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<AppView>()
    when(backend.isConfigured()).thenReturn(true)
    when(backend.getCurrentUserEmail()).thenResolve(null)
    when(backend.getManagerAccess()).thenResolve(anonymousAccess)
    const factory = { create: jest.fn(() => instance(backend)) }
    const presenter = new AppPresenter(instance(view), factory)

    await presenter.load()
    await presenter.load()

    expect(factory.create).toHaveBeenCalledTimes(1)
    verify(backend.isConfigured()).once()
    verify(view.setSupabaseConnection(true)).once()
    verify(view.updateUserInfo(deepEqual(emptyUserInfo))).twice()
    verify(backend.getCurrentUserEmail()).twice()
  })

  it('does not make auth calls when Supabase is not configured', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<AppView>()
    when(backend.isConfigured()).thenReturn(false)

    await new AppPresenter(instance(view), { create: () => instance(backend) }).load()

    verify(view.setSupabaseConnection(false)).once()
    verify(backend.getCurrentUserEmail()).never()
    verify(backend.getManagerAccess()).never()
  })
})

describe('AppPresenter for a signed-in coach', () => {
  it('loads the authenticated profile and manager role into shared user state', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<AppView>()
    when(backend.isConfigured()).thenReturn(true)
    when(backend.getCurrentUserEmail()).thenResolve('coach@livingdawn.test')
    when(backend.getManagerAccess()).thenResolve({
      userId: 'coach-1', coachId: 'coach-1', isCoach: true, isAdmin: false,
    })

    await new AppPresenter(instance(view), { create: () => instance(backend) }).load()

    verify(view.setSupabaseConnection(true)).once()
    verify(view.updateUserInfo(deepEqual({
      userId: 'coach-1', email: 'coach@livingdawn.test', isCoach: true, isAdmin: false, isLoading: false,
    }))).once()
  })
})

describe('ManagementPresenter for a visitor without manager access', () => {
  it('shows the restricted state and an empty dashboard', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<ManagementPageView>()
    when(backend.getManagerAccess()).thenResolve(anonymousAccess)
    const presenter = new ManagementPresenter(instance(view), { create: () => instance(backend) })

    await presenter.load()

    verify(view.showAccess(deepEqual(anonymousAccess))).once()
    verify(view.showSelectedCoach('')).once()
    verify(view.showDashboard(deepEqual(emptyManagerDashboard))).once()
    verify(backend.getManagerDashboard(anything())).never()
    verify(view.showBusy(false)).once()
  })

  it('does not send an otherwise valid service mutation for an anonymous visitor', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<ManagementPageView>()
    when(backend.getManagerAccess()).thenResolve(anonymousAccess)
    const presenter = new ManagementPresenter(instance(view), { create: () => instance(backend) })
    const form: ServiceFormInput = {
      name: 'Gentle Yoga', description: 'A slow practice.', type: 'group_class', category: 'yoga_movement',
      price: '18.50', duration: '60', published: true, active: true,
    }

    await presenter.load()
    const saved = await presenter.createService(form)

    expect(saved).toBe(false)
    verify(view.showError('You do not have permission to manage these records.')).once()
    verify(backend.createManagedService(anything(), anything())).never()
  })

  it('rejects valid session and schedule changes because the visitor has no manager permission', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<ManagementPageView>()
    const presenter = new ManagementPresenter(instance(view), { create: () => instance(backend) })
    const session = {
      serviceId: 'service-public', startsAt: '2030-05-10T10:00', endsAt: '2030-05-10T11:00',
      location: 'Studio', capacity: '8', priceOverride: '', status: 'open' as const,
    }
    const hours = {
      dayOfWeek: '1', startTime: '09:00', endTime: '17:00', effectiveFrom: '2030-01-01',
      effectiveUntil: '', timeZone: 'America/Denver', isActive: true,
    }

    await presenter.createSession(session)
    await presenter.updateSession('session-1', session)
    await presenter.createWeeklyAvailability(hours)
    await presenter.updateWeeklyAvailability('hours-1', hours)
    await presenter.deleteWeeklyAvailability('hours-1')
    await presenter.createOverrides({ from: '2030-05-10', through: '2030-05-11', type: 'day_off', startTime: '', endTime: '' })
    await presenter.deleteOverride('override-1')

    verify(view.showError('You do not have permission to manage these records.')).times(7)
    verify(backend.createManagedSession(anything())).never()
    verify(backend.updateManagedSession(anything(), anything())).never()
    verify(backend.createWeeklyAvailability(anything())).never()
    verify(backend.updateWeeklyAvailability(anything(), anything())).never()
    verify(backend.deleteWeeklyAvailability(anything())).never()
    verify(backend.createAvailabilityOverrides(anything())).never()
    verify(backend.deleteAvailabilityOverride(anything())).never()
  })

  it('validates service input before permitting a backend call', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<ManagementPageView>()
    const presenter = new ManagementPresenter(instance(view), { create: () => instance(backend) })

    const emptyName = await presenter.createService({
      name: '  ', description: '', type: 'group_class', category: 'other', price: '10', duration: '60', published: false, active: true,
    })
    const negativePrice = await presenter.createService({
      name: 'Yoga', description: '', type: 'group_class', category: 'other', price: '-1', duration: '60', published: false, active: true,
    })

    expect(emptyName).toBe(false)
    expect(negativePrice).toBe(false)
    verify(view.showError('Enter a service name.')).once()
    verify(view.showError('Enter a valid non-negative service price.')).once()
    verify(backend.createManagedService(anything(), anything())).never()
  })

  it('validates weekly hours in the presenter before attempting an unauthorized write', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<ManagementPageView>()
    const presenter = new ManagementPresenter(instance(view), { create: () => instance(backend) })

    await presenter.createWeeklyAvailability({
      dayOfWeek: '', startTime: '09:00', endTime: '17:00', effectiveFrom: '2030-01-01',
      effectiveUntil: '', timeZone: 'America/Denver', isActive: true,
    })

    verify(view.showError('Choose a valid day of the week.')).once()
    verify(backend.createWeeklyAvailability(anything())).never()
  })
})

describe('ManagementPresenter for an assigned coach', () => {
  it('creates a valid service for the assigned coach and reloads the dashboard', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<ManagementPageView>()
    const access = { userId: 'coach-1', coachId: 'coach-1', isCoach: true, isAdmin: false }
    when(backend.getManagerAccess()).thenResolve(access)
    when(backend.getManagerDashboard('coach-1')).thenResolve(emptyManagerDashboard)
    when(backend.createManagedService('coach-1', anything())).thenResolve('service-created')

    const presenter = new ManagementPresenter(instance(view), { create: () => instance(backend) })
    await presenter.load()
    const saved = await presenter.createService({
      name: '  Grounded Yoga  ', description: '  A gentle weekly practice. ',
      type: 'group_class', category: 'yoga_movement', price: '18', duration: '60', published: true, active: true,
    })

    expect(saved).toBe(true)
    verify(backend.createManagedService('coach-1', deepEqual({
      name: 'Grounded Yoga',
      short_description: 'A gentle weekly practice.',
      service_type: 'group_class',
      category: 'yoga_movement',
      base_price_cents: 1800,
      currency: 'USD',
      duration_minutes: 60,
      is_published: true,
      is_active: true,
    }))).once()
    verify(view.showMessage('Service created.')).once()
    verify(backend.getManagerDashboard('coach-1')).twice()
  })

  it('rejects malformed services, sessions, hours, and calendar overrides without calling the backend', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<ManagementPageView>()
    const presenter = new ManagementPresenter(instance(view), { create: () => instance(backend) })
    const service = (overrides: Partial<ServiceFormInput> = {}): ServiceFormInput => ({
      name: 'Yoga', description: '', type: 'group_class', category: 'other', price: '10', duration: '60', published: false, active: true, ...overrides,
    })
    const session = (overrides: Partial<SessionFormInput> = {}): SessionFormInput => ({
      serviceId: 'service-1', startsAt: '2030-05-10T10:00', endsAt: '2030-05-10T11:00',
      location: '', capacity: '8', priceOverride: '', status: 'open', ...overrides,
    })
    const hours = (overrides: Partial<WeeklyHoursFormInput> = {}): WeeklyHoursFormInput => ({
      dayOfWeek: '1', startTime: '09:00', endTime: '17:00', effectiveFrom: '2030-01-01',
      effectiveUntil: '', timeZone: 'America/Denver', isActive: true, ...overrides,
    })
    const changes = (overrides: Partial<AvailabilityOverrideFormInput> = {}): AvailabilityOverrideFormInput => ({
      from: '2030-05-10', through: '2030-05-10', type: 'add_time', startTime: '09:00', endTime: '12:00', ...overrides,
    })

    await presenter.createService(service({ type: 'invalid' as ServiceFormInput['type'] }))
    await presenter.createService(service({ price: 'not-a-price' }))
    await presenter.createService(service({ type: 'appointment', duration: '50' }))
    await presenter.createSession(session({ serviceId: ' ' }))
    await presenter.createSession(session({ startsAt: 'invalid-date' }))
    await presenter.createSession(session({ capacity: '1.5' }))
    await presenter.createSession(session({ capacity: '0' }))
    await presenter.createSession(session({ priceOverride: 'invalid-price' }))
    await presenter.createSession(session({ status: 'pending' as SessionFormInput['status'] }))
    await presenter.createWeeklyAvailability(hours({ dayOfWeek: '7' }))
    await presenter.createWeeklyAvailability(hours({ endTime: '09:00' }))
    await presenter.createWeeklyAvailability(hours({ effectiveFrom: '2030-02-30' }))
    await presenter.createWeeklyAvailability(hours({ effectiveUntil: '2029-12-31' }))
    await presenter.createWeeklyAvailability(hours({ timeZone: 'Not/A_Timezone' }))
    await presenter.createOverrides(changes({ type: 'unknown' as AvailabilityOverrideFormInput['type'] }))
    await presenter.createOverrides(changes({ from: '2030-02-30' }))
    await presenter.createOverrides(changes({ from: '2030-05-11', through: '2030-05-10' }))
    await presenter.createOverrides(changes({ from: '2030-01-01', through: '2031-01-01' }))
    await presenter.createOverrides(changes({ startTime: '12:00', endTime: '12:00' }))

    for (const message of [
      'Choose a valid service type.', 'Enter a valid non-negative service price.',
      'Choose a duration from 15 to 240 minutes in 15 minute increments.', 'Choose a service before adding a session.',
      'Enter a valid start and end time. The end must be later than the start.',
      'Session capacity must be a positive whole number.',
      'Enter a valid non-negative session price, or leave it blank to use the service price.',
      'Choose a valid session status.', 'Choose a valid day of the week.',
      'Enter valid work hours with the end later than the start.', 'Enter valid effective dates for the weekly hours.',
      'The effective-until date must be on or after the start date.',
      'Enter a valid time zone, such as America/Denver.', 'Choose a valid calendar change type.',
      'Choose valid dates for the calendar change.', 'Choose a date range of 1 to 366 days.',
      'Enter valid hours with the end later than the start.',
    ]) verify(view.showError(message)).times(message === 'Session capacity must be a positive whole number.' ? 2 : 1)
    verify(backend.createManagedService(anything(), anything())).never()
    verify(backend.createManagedSession(anything())).never()
    verify(backend.createWeeklyAvailability(anything())).never()
    verify(backend.createAvailabilityOverrides(anything())).never()
  })
})

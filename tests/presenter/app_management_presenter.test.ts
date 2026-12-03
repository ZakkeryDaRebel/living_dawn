import { anything, deepEqual, instance, mock, verify, when } from 'ts-mockito'
import { AppPresenter } from '../../src/presenter/AppPresenter'
import type { AppView } from '../../src/presenter/AppPresenter'
import { ManagementPresenter } from '../../src/presenter/ManagementPresenter'
import type { ManagementPageView, ServiceFormInput } from '../../src/presenter/ManagementPresenter'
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
      name: 'Gentle Yoga', description: 'A slow practice.', type: 'group_class',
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
      name: '  ', description: '', type: 'group_class', price: '10', duration: '60', published: false, active: true,
    })
    const negativePrice = await presenter.createService({
      name: 'Yoga', description: '', type: 'group_class', price: '-1', duration: '60', published: false, active: true,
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

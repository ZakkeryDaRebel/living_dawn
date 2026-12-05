/** @jest-environment jsdom */
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ManagementPage } from '../../src/component/ManagementPage'
import type { AvailabilityOverride, CoachProfile, ManagerAccess, ManagerDashboardData, ServiceListing, Session, WeeklyAvailability } from '../../src/model/types'
import type { ManagementPageView, ManagementPresenter } from '../../src/presenter/ManagementPresenter'

const service: ServiceListing = {
  id: 'service-1', coach_id: 'coach-1', name: 'Slow Flow Yoga', short_description: 'Gentle movement',
  service_type: 'group_class', category: 'yoga_movement', base_price_cents: 2500, currency: 'USD', duration_minutes: 60, photos: [],
  is_published: true, is_active: true, sessions: [],
}
const appointment: ServiceListing = {
  ...service, id: 'service-2', name: 'Health Coaching', service_type: 'appointment', category: 'health_coaching', duration_minutes: 60,
}
const session: Session = {
  id: 'session-1', service_id: service.id, starts_at: '2030-05-10T16:00:00.000Z', ends_at: '2030-05-10T17:00:00.000Z',
  location: 'Studio', capacity: 10, status: 'open', price_override_cents: null,
}
const hours: WeeklyAvailability = {
  id: 'hours-1', coach_id: 'coach-1', day_of_week: 1, start_local_time: '09:00:00', end_local_time: '17:00:00',
  time_zone: 'America/Denver', effective_from: '2030-01-01', effective_until: null, is_active: true,
}
const override: AvailabilityOverride = {
  id: 'override-1', coach_id: 'coach-1', local_date: '2030-05-11', override_type: 'day_off', start_local_time: null, end_local_time: null,
}
const dashboard: ManagerDashboardData = {
  services: [service, appointment], sessions: [session], weeklyAvailability: [hours], overrides: [override],
}
const coach: CoachProfile = { profile_id: 'coach-1', full_name: 'Jordan Coach', bio: null, credentials: null, specialties: [] }
const admin: ManagerAccess = { userId: 'admin-1', coachId: null, isCoach: false, isAdmin: true }
const coachAccess: ManagerAccess = { userId: 'coach-1', coachId: 'coach-1', isCoach: true, isAdmin: false }

function renderManager(access = coachAccess) {
  const actions = {
    initialize: jest.fn(), selectCoach: jest.fn(), createService: jest.fn().mockResolvedValue(true), createServiceWithId: jest.fn().mockResolvedValue('service-new'), validateServiceImages: jest.fn().mockReturnValue(true), uploadServiceImages: jest.fn().mockResolvedValue(true), deleteServiceImage: jest.fn().mockResolvedValue(true), updateService: jest.fn().mockResolvedValue(true),
    createSession: jest.fn(), updateSession: jest.fn(), createWeeklyAvailability: jest.fn(), updateWeeklyAvailability: jest.fn(),
    deleteWeeklyAvailability: jest.fn(), createOverrides: jest.fn(), deleteOverride: jest.fn(),
  }
  const factory = ((view: ManagementPageView) => {
    view.showAccess(access)
    view.showCoachOptions([coach])
    view.showSelectedCoach('coach-1')
    view.showDashboard(dashboard)
    view.showBusy(false)
    return actions as unknown as ManagementPresenter
  })
  return { ...render(<ManagementPage presenterFactory={factory} />), actions }
}

describe('ManagementPage coach and admin workflows', () => {
  it('creates and edits services with a general duration and public visibility controls', async () => {
    const user = userEvent.setup()
    const { actions } = renderManager()

    expect(screen.getByText('Your practice')).toBeInTheDocument()
    expect(screen.getByText('Slow Flow Yoga')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '＋ New service' }))
    await user.type(screen.getByLabelText('Service name'), 'Morning Yoga')
    await user.type(screen.getByLabelText('Price (USD)'), '35')
    await user.selectOptions(screen.getByLabelText('Type'), 'appointment')
    await user.clear(screen.getByLabelText('Duration (minutes)'))
    await user.type(screen.getByLabelText('Duration (minutes)'), '30')
    await user.click(screen.getByLabelText('List on What we offer and the public calendar'))
    await user.click(screen.getByRole('button', { name: 'Create service' }))
    expect(actions.createServiceWithId).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Morning Yoga', price: '35', type: 'appointment', duration: '30', published: true,
    }))

    await user.click(screen.getByRole('button', { name: /Slow Flow Yoga/ }))
    expect(screen.getByRole('heading', { name: 'Edit service' })).toBeInTheDocument()
    expect(screen.getByLabelText('Service name')).toHaveValue('Slow Flow Yoga')
    await user.click(screen.getByRole('button', { name: 'Cancel edit' }))
    expect(screen.getByRole('heading', { name: 'Create a service' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Slow Flow Yoga/ }))
    await user.clear(screen.getByLabelText('Short description'))
    await user.type(screen.getByLabelText('Short description'), 'Updated copy')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(actions.updateService).toHaveBeenCalledWith('service-1', expect.objectContaining({ description: 'Updated copy' }))
    expect(screen.getByRole('heading', { name: 'Create a service' })).toBeInTheDocument()
  })

  it('creates sessions and edits the displayed session details', async () => {
    const user = userEvent.setup()
    const { actions } = renderManager()
    await user.click(screen.getByRole('button', { name: 'Sessions' }))
    const createForm = document.querySelector('.manager-two-panels .manager-form') as HTMLFormElement
    await user.selectOptions(within(createForm).getByLabelText('Service'), 'service-2')
    expect(within(createForm).getByLabelText('Capacity')).toHaveValue(1)
    await user.selectOptions(within(createForm).getByLabelText('Service'), 'service-1')
    expect(within(createForm).getByLabelText('Capacity')).toHaveValue(10)
    await user.type(within(createForm).getByLabelText('Starts'), '2030-06-01T09:00')
    await user.type(within(createForm).getByLabelText('Ends'), '2030-06-01T10:00')
    await user.type(within(createForm).getByLabelText('Location'), 'Community studio')
    await user.click(screen.getByRole('button', { name: 'Add session' }))
    expect(actions.createSession).toHaveBeenCalledWith(expect.objectContaining({
      serviceId: 'service-1', location: 'Community studio', capacity: '10', status: 'open',
    }))

    const sessionForm = document.querySelector('.managed-session') as HTMLFormElement
    expect(within(sessionForm).getByText('Slow Flow Yoga')).toBeInTheDocument()
    await user.selectOptions(within(sessionForm).getByLabelText('Status'), 'cancelled')
    await user.clear(within(sessionForm).getByLabelText('Capacity'))
    await user.type(within(sessionForm).getByLabelText('Capacity'), '6')
    await user.click(within(sessionForm).getByRole('button', { name: 'Save session' }))
    expect(actions.updateSession).toHaveBeenCalledWith('session-1', expect.objectContaining({
      status: 'cancelled', capacity: '6', serviceId: 'service-1',
    }))
  })

  it('adds, updates, deletes weekly hours and saves/removes time-off overrides', async () => {
    const user = userEvent.setup()
    const { actions } = renderManager()
    await user.click(screen.getByRole('button', { name: 'Work hours & time off' }))
    const weeklyEntryForm = document.querySelector('.hours-layout .manager-form') as HTMLFormElement
    await user.selectOptions(within(weeklyEntryForm).getByLabelText('Day of week'), '5')
    await user.clear(within(weeklyEntryForm).getByLabelText('Time zone'))
    await user.type(within(weeklyEntryForm).getByLabelText('Time zone'), 'America/Chicago')
    await user.click(within(weeklyEntryForm).getByRole('button', { name: 'Add weekly hours' }))
    expect(actions.createWeeklyAvailability).toHaveBeenCalledWith(expect.objectContaining({ dayOfWeek: '5', timeZone: 'America/Chicago' }))

    const weeklyForm = document.querySelector('.weekly-hours-row') as HTMLFormElement
    await user.click(within(weeklyForm).getByLabelText('Active'))
    await user.click(within(weeklyForm).getByRole('button', { name: 'Save' }))
    expect(actions.updateWeeklyAvailability).toHaveBeenCalledWith('hours-1', expect.objectContaining({ isActive: false }))
    await user.click(within(weeklyForm).getByRole('button', { name: 'Delete' }))
    expect(actions.deleteWeeklyAvailability).toHaveBeenCalledWith('hours-1')

    expect(screen.getByText(/day off \/ vacation/i)).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Change type'), 'add_time')
    expect(within(document.querySelector('.override-form') as HTMLFormElement).getByLabelText('Start time')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Change type'), 'replace_day')
    await user.click(screen.getByRole('button', { name: 'Save calendar change' }))
    expect(actions.createOverrides).toHaveBeenCalledWith(expect.objectContaining({ type: 'replace_day' }))
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(actions.deleteOverride).toHaveBeenCalledWith('override-1')
  })

  it('lets an admin choose a coach and reflects the selected coach in the workspace', async () => {
    const user = userEvent.setup()
    const { actions } = renderManager(admin)
    expect(screen.getByText('Administrator workspace')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Manage coach'), 'coach-1')
    expect(actions.selectCoach).toHaveBeenCalledWith('coach-1')
  })
})

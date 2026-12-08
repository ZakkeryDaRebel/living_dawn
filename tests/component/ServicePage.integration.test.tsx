/** @jest-environment jsdom */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ServicePage } from '../../src/component/ServicePage'
import { SupabaseConnectionContext } from '../../src/component/userInfo/UserInfoContexts'
import { ServicePresenter, type ServiceBackend } from '../../src/presenter/ServicePresenter'
import { serviceFixture } from '../fixtures/serviceFixture'
import type { AppointmentSlot } from '../../src/model/types'

function sessionThisMonthOrNext() {
  const start = new Date()
  start.setDate(start.getDate() + 2)
  start.setHours(12, 0, 0, 0)
  const end = new Date(start.getTime() + 60 * 60 * 1000)
  return { ...serviceFixture.sessions[0], starts_at: start.toISOString(), ends_at: end.toISOString() }
}

describe('ServicePage integration', () => {
  it('renders public services and shows the sign-in prompt when an anonymous visitor tries to book', async () => {
    const backend: ServiceBackend = {
      getServices: jest.fn().mockResolvedValue([{ ...serviceFixture, sessions: [sessionThisMonthOrNext()] }]),
      reserveSession: jest.fn().mockRejectedValue(new Error('Sign in or create an account before booking a session.')),
      getPublicAppointmentAvailability: jest.fn().mockResolvedValue([]),
      reserveAppointment: jest.fn(),
    }

    render(<ServicePage presenterFactory={(view) => new ServicePresenter(view, { create: () => backend })} />)
    expect(await screen.findByText('Slow Flow Yoga', { selector: 'strong' })).toBeInTheDocument()
    expect(screen.getAllByRole('region').some((region) => region.getAttribute('aria-label')?.includes(new Date().getFullYear().toString()))).toBe(true)
    expect(screen.getByText('The Sunroom')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: /, 1 session/ })[0])
    fireEvent.change(screen.getByLabelText('Filter by service'), { target: { value: 'yoga-1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    fireEvent.change(screen.getByLabelText('Filter by coach'), { target: { value: 'coach-1' } })

    fireEvent.click(screen.getByRole('button', { name: /reserve a spot/i }))

    await waitFor(() => expect(backend.reserveSession).toHaveBeenCalledWith('session-1', 0, 'cash'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign in or create an account before booking a session.')
    expect(screen.getByRole('alert').querySelector('a')).toHaveAttribute('href', '#account')
    expect(backend.getServices).toHaveBeenCalledTimes(1)
  })

  it('shows two stacked months, loads one-on-one slots on selection, and reports booking errors', async () => {
    const appointment = { ...serviceFixture, id: 'appointment-1', name: 'Health Coaching', service_type: 'appointment' as const, sessions: [] }
    const slotDate = new Date()
    slotDate.setDate(slotDate.getDate() + 3)
    slotDate.setHours(10, 0, 0, 0)
    const slot: AppointmentSlot = {
      local_date: `${slotDate.getFullYear()}-${String(slotDate.getMonth() + 1).padStart(2, '0')}-${String(slotDate.getDate()).padStart(2, '0')}`,
      starts_at: slotDate.toISOString(),
      ends_at: new Date(slotDate.getTime() + 60 * 60 * 1000).toISOString(),
      time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }
    const backend: ServiceBackend = {
      getServices: jest.fn().mockResolvedValue([appointment]),
      reserveSession: jest.fn(),
      getPublicAppointmentAvailability: jest.fn().mockResolvedValue([slot]),
      reserveAppointment: jest.fn().mockRejectedValue(new Error('Reservation service unavailable')),
    }

    render(
      <SupabaseConnectionContext.Provider value>
        <ServicePage presenterFactory={(view) => new ServicePresenter(view, { create: () => backend })} />
      </SupabaseConnectionContext.Provider>,
    )
    expect(await screen.findByRole('button', { name: /Health Coaching/ })).toBeInTheDocument()
    expect(screen.getAllByRole('region').filter((region) => region.classList.contains('month-calendar'))).toHaveLength(2)
    expect(screen.queryByText(/Preview schedule/)).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'No group sessions are scheduled yet.' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Health Coaching/ }))
    const slotButton = await screen.findByRole('button', { name: /Ends/ })
    expect(slotButton).toHaveTextContent('60 minutes')
    fireEvent.click(slotButton)
    await waitFor(() => expect(backend.reserveAppointment).toHaveBeenCalledWith('appointment-1', slot.local_date, slot.starts_at))
    expect(await screen.findByRole('alert')).toHaveTextContent('Reservation service unavailable')
    expect(screen.getByRole('alert').querySelector('a')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Group sessions/ }))
    expect(screen.getByLabelText('Filter by service')).toBeInTheDocument()
  })

  it('shows a clear empty state when a selected one-on-one service has no free times', async () => {
    const appointment = { ...serviceFixture, id: 'appointment-empty', name: 'Weights Training', service_type: 'appointment' as const, sessions: [] }
    const backend: ServiceBackend = {
      getServices: jest.fn().mockResolvedValue([appointment]),
      reserveSession: jest.fn(),
      getPublicAppointmentAvailability: jest.fn().mockResolvedValue([]),
      reserveAppointment: jest.fn(),
    }
    render(<ServicePage presenterFactory={(view) => new ServicePresenter(view, { create: () => backend })} />)
    fireEvent.click(await screen.findByRole('button', { name: /Weights Training/ }))
    expect(await screen.findByRole('heading', { name: 'No appointment times are available yet.' })).toBeInTheDocument()
  })

  it('uses the same coach filter for group sessions and one-on-one services', async () => {
    const coachTwoGroup = {
      ...serviceFixture,
      id: 'yoga-coach-two',
      coach_id: 'coach-2',
      coach_name: 'Jordan Reyes',
      name: 'Yoga in the Park',
      sessions: [{ ...sessionThisMonthOrNext(), id: 'session-coach-two', service_id: 'yoga-coach-two' }],
    }
    const coachOneAppointment = {
      ...serviceFixture,
      id: 'appointment-coach-one',
      name: 'Health Coaching Consultation',
      service_type: 'appointment' as const,
      sessions: [],
    }
    const coachTwoAppointment = {
      ...coachOneAppointment,
      id: 'appointment-coach-two',
      coach_id: 'coach-2',
      coach_name: 'Jordan Reyes',
      name: 'Weights Training',
    }
    const backend: ServiceBackend = {
      getServices: jest.fn().mockResolvedValue([coachOneAppointment, coachTwoAppointment, coachTwoGroup]),
      reserveSession: jest.fn(),
      getPublicAppointmentAvailability: jest.fn().mockResolvedValue([]),
      reserveAppointment: jest.fn(),
    }

    render(<ServicePage presenterFactory={(view) => new ServicePresenter(view, { create: () => backend })} />)
    expect(await screen.findByRole('button', { name: /Health Coaching/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Weights Training/ })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Filter by coach'), { target: { value: 'coach-1' } })
    expect(screen.getByRole('button', { name: /Health Coaching/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Weights Training/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Health Coaching/ }))
    expect(screen.getByLabelText('Filter by coach')).toHaveValue('coach-1')
    expect(await screen.findByText('No appointment times are available yet.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Filter by coach'), { target: { value: 'coach-2' } })
    expect(screen.getByRole('button', { name: /Weights Training/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Health Coaching/ })).not.toBeInTheDocument()
    expect(screen.getByText('Yoga in the Park', { selector: 'strong' })).toBeInTheDocument()
    expect(screen.getByLabelText('Filter by service')).toBeInTheDocument()
  })

  it('shows an empty calendar when no sessions are published', async () => {
    const backend: ServiceBackend = {
      getServices: jest.fn().mockResolvedValue([]),
      reserveSession: jest.fn(),
      getPublicAppointmentAvailability: jest.fn().mockResolvedValue([]),
      reserveAppointment: jest.fn(),
    }
    render(<ServicePage presenterFactory={(view) => new ServicePresenter(view, { create: () => backend })} />)
    expect(await screen.findByRole('heading', { name: 'Nothing on the calendar just yet.' })).toBeInTheDocument()
    expect(screen.getAllByRole('region').filter((region) => region.classList.contains('month-calendar'))).toHaveLength(2)
  })
})

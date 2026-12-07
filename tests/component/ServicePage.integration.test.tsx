/** @jest-environment jsdom */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ServicePage } from '../../src/component/ServicePage'
import { SupabaseConnectionContext } from '../../src/component/userInfo/UserInfoContexts'
import { ServicePresenter, type ServiceBackend } from '../../src/presenter/ServicePresenter'
import { serviceFixture } from '../fixtures/serviceFixture'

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
    }

    render(<ServicePage presenterFactory={(view) => new ServicePresenter(view, { create: () => backend })} />)
    expect(await screen.findByText('Slow Flow Yoga', { selector: 'strong' })).toBeInTheDocument()
    expect(screen.getAllByRole('region').some((region) => region.getAttribute('aria-label')?.includes(new Date().getFullYear().toString()))).toBe(true)
    expect(screen.getByText('The Sunroom')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /reserve a spot/i }))

    await waitFor(() => expect(backend.reserveSession).toHaveBeenCalledWith('session-1', 0, 'cash'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign in or create an account before booking a session.')
    expect(screen.getByRole('alert').querySelector('a')).toHaveAttribute('href', '#account')
    expect(backend.getServices).toHaveBeenCalledTimes(1)
  })

  it('shows the two-month calendar and reports non-auth booking errors', async () => {
    const appointment = {
      ...serviceFixture, id: 'appointment-1', name: 'Health Coaching', service_type: 'appointment' as const,
      sessions: [],
    }
    const availableAppointment = {
      ...appointment,
      id: 'appointment-2',
      sessions: [{ ...sessionThisMonthOrNext(), id: 'session-2', location: null }],
    }
    const backend: ServiceBackend = {
      getServices: jest.fn().mockResolvedValue([appointment, availableAppointment]),
      reserveSession: jest.fn().mockRejectedValue(new Error('Reservation service unavailable')),
    }

    render(
      <SupabaseConnectionContext.Provider value>
        <ServicePage presenterFactory={(view) => new ServicePresenter(view, { create: () => backend })} />
      </SupabaseConnectionContext.Provider>,
    )
    expect(await screen.findByText('Health Coaching', { selector: 'strong' })).toBeInTheDocument()
    expect(screen.getAllByRole('region').filter((region) => region.classList.contains('month-calendar'))).toHaveLength(2)
    expect(screen.queryByText(/Preview schedule/)).not.toBeInTheDocument()
    expect(screen.getByText('Location shared after booking')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /reserve a spot/i }))
    await waitFor(() => expect(backend.reserveSession).toHaveBeenCalledWith('session-2', 0, 'cash'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Reservation service unavailable')
    expect(screen.getByRole('alert').querySelector('a')).toBeNull()
  })

  it('shows an empty calendar when no sessions are published', async () => {
    const backend: ServiceBackend = {
      getServices: jest.fn().mockResolvedValue([]),
      reserveSession: jest.fn(),
    }
    render(<ServicePage presenterFactory={(view) => new ServicePresenter(view, { create: () => backend })} />)
    expect(await screen.findByRole('heading', { name: 'Nothing on the calendar just yet.' })).toBeInTheDocument()
    expect(screen.getAllByRole('region').filter((region) => region.classList.contains('month-calendar'))).toHaveLength(2)
  })
})

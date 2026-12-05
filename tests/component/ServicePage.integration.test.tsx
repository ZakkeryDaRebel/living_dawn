/** @jest-environment jsdom */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ServicePage } from '../../src/component/ServicePage'
import { SupabaseConnectionContext } from '../../src/component/userInfo/UserInfoContexts'
import { ServicePresenter, type ServiceBackend } from '../../src/presenter/ServicePresenter'
import { serviceFixture } from '../fixtures/serviceFixture'

describe('ServicePage integration', () => {
  it('renders public services and shows the sign-in prompt when an anonymous visitor tries to book', async () => {
    const backend: ServiceBackend = {
      getServices: jest.fn().mockResolvedValue([serviceFixture]),
      reserveSession: jest.fn().mockRejectedValue(new Error('Sign in or create an account before booking a session.')),
    }

    render(<ServicePage presenterFactory={(view) => new ServicePresenter(view, { create: () => backend })} />)
    expect(await screen.findByRole('heading', { name: 'Slow Flow Yoga' })).toBeInTheDocument()
    expect(screen.getByText('$18.00')).toBeInTheDocument()
    expect(screen.getByText('The Sunroom')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /reserve a spot/i }))

    await waitFor(() => expect(backend.reserveSession).toHaveBeenCalledWith('session-1', 0, 'cash'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign in or create an account before booking a session.')
    expect(screen.getByRole('alert').querySelector('a')).toHaveAttribute('href', '#account')
    expect(backend.getServices).toHaveBeenCalledTimes(1)
  })

  it('renders appointment and empty-session states for a connected calendar and reports non-auth booking errors', async () => {
    const appointment = {
      ...serviceFixture, id: 'appointment-1', name: 'Health Coaching', service_type: 'appointment' as const,
      appointment_duration_minutes: null, sessions: [],
    }
    const availableAppointment = {
      ...appointment,
      id: 'appointment-2',
      sessions: [{ ...serviceFixture.sessions[0], id: 'session-2', location: null }],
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
    expect(await screen.findAllByRole('heading', { name: 'Health Coaching' })).toHaveLength(2)
    expect(screen.queryByText(/Preview schedule/)).not.toBeInTheDocument()
    expect(screen.getByText('No upcoming times listed. Check back soon.')).toBeInTheDocument()
    expect(screen.getAllByText(/60 min/)).toHaveLength(2)
    expect(screen.getByText('Location shared after booking')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /reserve a spot/i }))
    await waitFor(() => expect(backend.reserveSession).toHaveBeenCalledWith('session-2', 0, 'cash'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Reservation service unavailable')
    expect(screen.getByRole('alert').querySelector('a')).toBeNull()
  })
})

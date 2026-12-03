/** @jest-environment jsdom */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ServicePage } from '../../src/component/ServicePage'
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
})

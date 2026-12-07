/** @jest-environment jsdom */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { anything, instance, mock, when } from 'ts-mockito'
import type { Booking } from '../../src/model/types'
import type { SupabaseService } from '../../src/model/SupabaseService'
import { AccountPage } from '../../src/component/AccountPage'
import { UserInfoProvider } from '../../src/component/userInfo/UserInfoProvider'
import { useUserInfoActions } from '../../src/component/userInfo/UserInfoHooks'
import { AccountPresenter } from '../../src/presenter/AccountPresenter'

const booking: Booking = {
  id: 'booking-signed-in',
  status: 'confirmed',
  subtotal_cents: 1800,
  total_cents: 1800,
  currency: 'USD',
  created_at: '2030-04-01T12:00:00Z',
  session: {
    id: 'session-signed-in',
    starts_at: '2030-04-10T16:00:00Z',
    ends_at: '2030-04-10T17:00:00Z',
    service: { name: 'Slow Flow Yoga' },
  },
}

function EnableAuth() {
  const actions = useUserInfoActions()
  return <button onClick={() => actions.setSupabaseConnection(true)}>Enable auth</button>
}

describe('AccountPage signed-in integration', () => {
  it('signs in, displays the account booking, and signs out back to the auth form', async () => {
    const backend = mock<SupabaseService>()
    let authCallback: ((event: string, email: string | null) => void) | undefined
    when(backend.onAuthStateChange(anything())).thenCall((callback: (event: string, email: string | null) => void) => {
      authCallback = callback
      return () => undefined
    })
    when(backend.getCurrentUserEmail()).thenResolve(null)
    when(backend.signIn('customer@livingdawn.test', 'safe-test-password')).thenResolve()
    when(backend.getMyBookings()).thenResolve([booking])
    when(backend.signOut()).thenResolve()

    const { container } = render(
      <UserInfoProvider>
        <EnableAuth />
        <AccountPage presenterFactory={(view) => new AccountPresenter(view, { create: () => instance(backend) })} />
      </UserInfoProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Enable auth' }))
    await screen.findByRole('heading', { name: 'My account' })
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'customer@livingdawn.test' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'safe-test-password' } })
    fireEvent.click(container.querySelector('.form-submit')!)

    expect(await screen.findByRole('status')).toHaveTextContent('You’re signed in.')
    await act(async () => {
      authCallback?.('SIGNED_IN', 'customer@livingdawn.test')
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(await screen.findByRole('heading', { name: 'Welcome, customer@livingdawn.test' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Slow Flow Yoga' })).toBeInTheDocument()
    expect(screen.getByText('$18.00')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Create an account' })).toBeInTheDocument())
    expect(screen.queryByRole('heading', { name: 'Welcome, customer@livingdawn.test' })).not.toBeInTheDocument()
  })

  it('shows the email verification notice after registration without an immediate session', async () => {
    const backend = mock<SupabaseService>()
    when(backend.onAuthStateChange(anything())).thenReturn(() => undefined)
    when(backend.getCurrentUserEmail()).thenResolve(null)
    when(backend.signUp('New Preview Customer', 'new-preview@livingdawn.test', 'safe-test-password')).thenResolve(false)

    const { container } = render(
      <UserInfoProvider>
        <EnableAuth />
        <AccountPage presenterFactory={(view) => new AccountPresenter(view, { create: () => instance(backend) })} />
      </UserInfoProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Enable auth' }))
    await screen.findByRole('heading', { name: 'My account' })
    fireEvent.click(screen.getByRole('button', { name: 'Create an account' }))
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'New Preview Customer' } })
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'new-preview@livingdawn.test' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'safe-test-password' } })
    fireEvent.click(container.querySelector('.form-submit')!)

    expect(await screen.findByRole('status')).toHaveTextContent('Check your email for a verification link.')
  })
})

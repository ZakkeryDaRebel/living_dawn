/** @jest-environment jsdom */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { anything, instance, mock, when, verify } from 'ts-mockito'
import type { Booking } from '../../src/model/types'
import type { SupabaseService } from '../../src/model/SupabaseService'
import { AccountPage } from '../../src/component/AccountPage'
import { UserInfoProvider } from '../../src/component/userInfo/UserInfoProvider'
import { useUserInfoActions } from '../../src/component/userInfo/UserInfoHooks'
import { AccountPresenter } from '../../src/presenter/AccountPresenter'

const email = 'customer.talia@livingdawn.test'

function EnableAuth() {
  const actions = useUserInfoActions()
  return <button onClick={() => actions.setSupabaseConnection(true)}>Enable auth</button>
}

function booking(id: string, status: Booking['status'], startsAt: string): Booking {
  return {
    id, status, subtotal_cents: 2500, total_cents: 2500, currency: 'USD', created_at: '2030-01-01T00:00:00Z',
    session: { id: `session-${id}`, starts_at: startsAt, ends_at: startsAt, service: { name: 'Slow Flow Yoga' } },
  }
}

function renderAccount(backend: SupabaseService) {
  return render(
    <UserInfoProvider>
      <EnableAuth />
      <AccountPage presenterFactory={(view) => new AccountPresenter(view, { create: () => backend })} />
    </UserInfoProvider>,
  )
}

describe('AccountPage booking cancellation and account deletion', () => {
  it('cancels only an eligible future booking and refreshes the visible booking list', async () => {
    const backend = mock<SupabaseService>()
    const futureBooking = booking('future-booking', 'confirmed', new Date(Date.now() + 86_400_000).toISOString())
    const pastBooking = booking('past-booking', 'confirmed', new Date(Date.now() - 86_400_000).toISOString())
    futureBooking.session!.service!.name = 'Future Session'
    pastBooking.session!.service!.name = 'Past Session'
    let bookings = [futureBooking, pastBooking]
    when(backend.onAuthStateChange(anything())).thenReturn(() => undefined)
    when(backend.getCurrentUserEmail()).thenResolve(email)
    when(backend.getMyBookings()).thenCall(() => Promise.resolve(bookings))
    when(backend.cancelMyBooking('future-booking')).thenCall(() => {
      bookings = bookings.filter((item) => item.id !== 'future-booking')
      return Promise.resolve()
    })

    renderAccount(instance(backend))
    fireEvent.click(screen.getByRole('button', { name: 'Enable auth' }))
    expect(await screen.findByRole('heading', { name: `Welcome, ${email}` })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Cancel booking' })).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel booking' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Your booking has been cancelled.')
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancel booking' })).not.toBeInTheDocument())
    expect(screen.queryByText('Future Session')).not.toBeInTheDocument()
    expect(screen.getByText('Past Session')).toBeInTheDocument()
    verify(backend.cancelMyBooking('future-booking')).once()
  })

  it('requires the exact deletion phrase and email, and lets the user cancel the deletion flow', async () => {
    const backend = mock<SupabaseService>()
    when(backend.onAuthStateChange(anything())).thenReturn(() => undefined)
    when(backend.getCurrentUserEmail()).thenResolve(email)
    when(backend.getMyBookings()).thenResolve([])
    when(backend.deleteMyAccount(`I agree to delete my account ${email}`)).thenResolve()

    renderAccount(instance(backend))
    fireEvent.click(screen.getByRole('button', { name: 'Enable auth' }))
    await screen.findByRole('heading', { name: `Welcome, ${email}` })
    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }))
    const confirm = screen.getByRole('button', { name: 'Confirm delete account' })
    expect(confirm).toBeDisabled()

    fireEvent.change(screen.getByRole('textbox', { name: 'Account deletion confirmation' }), {
      target: { value: `I agree to delete my account someone-else@example.test` },
    })
    expect(confirm).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel deletion' }))
    expect(screen.queryByText('Delete your account')).not.toBeInTheDocument()
    verify(backend.deleteMyAccount(anything())).never()

    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Account deletion confirmation' }), {
      target: { value: `I agree to delete my account ${email}` },
    })
    expect(screen.getByRole('button', { name: 'Confirm delete account' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm delete account' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Your account has been deleted.')
    expect(await screen.findByRole('button', { name: 'Create an account' })).toBeInTheDocument()
    verify(backend.deleteMyAccount(`I agree to delete my account ${email}`)).once()
  })
})

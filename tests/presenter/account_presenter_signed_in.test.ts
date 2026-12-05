import { anything, deepEqual, instance, mock, verify, when } from 'ts-mockito'
import type { Booking } from '../../src/model/types'
import type { SupabaseService } from '../../src/model/SupabaseService'
import { AccountPresenter } from '../../src/presenter/AccountPresenter'
import type { AccountPageView } from '../../src/presenter/AccountPresenter'

const sampleBooking: Booking = {
  id: 'booking-1',
  status: 'confirmed',
  subtotal_cents: 1800,
  total_cents: 1800,
  currency: 'USD',
  created_at: '2030-04-01T12:00:00Z',
  session: {
    id: 'session-1',
    starts_at: '2030-04-10T16:00:00Z',
    ends_at: '2030-04-10T17:00:00Z',
    service: { name: 'Slow Flow Yoga' },
  },
}

describe('AccountPresenter for signed-in account flows', () => {
  it('loads the signed-in email and bookings, clearing loading afterward', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<AccountPageView>()
    when(backend.getCurrentUserEmail()).thenResolve('customer@livingdawn.test')
    when(backend.getMyBookings()).thenResolve([sampleBooking])

    await new AccountPresenter(instance(view), { create: () => instance(backend) }).load()

    verify(view.showEmail('customer@livingdawn.test')).once()
    verify(view.showLoading(true)).once()
    verify(view.showBookings(deepEqual([sampleBooking]))).once()
    verify(view.showLoading(false)).once()
  })

  it('reports successful sign-in, both registration outcomes, and sign-out', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<AccountPageView>()
    when(backend.signIn('customer@livingdawn.test', 'safe-test-password')).thenResolve()
    when(backend.signUp('New Customer', 'new@livingdawn.test', 'safe-test-password')).thenResolve(false)
    when(backend.signUp('Confirmed Customer', 'confirmed@livingdawn.test', 'safe-test-password')).thenResolve(true)
    when(backend.signOut()).thenResolve()

    const presenter = new AccountPresenter(instance(view), { create: () => instance(backend) })
    await presenter.signIn('customer@livingdawn.test', 'safe-test-password')
    await presenter.signUp('New Customer', 'new@livingdawn.test', 'safe-test-password')
    await presenter.signUp('Confirmed Customer', 'confirmed@livingdawn.test', 'safe-test-password')
    await presenter.signOut()

    verify(view.showMessage('You’re signed in.')).once()
    verify(view.showMessage('Check your email for a verification link. You can sign in after confirming your address.')).once()
    verify(view.showMessage('Your account is ready.')).once()
    verify(view.showEmail(null)).once()
    verify(view.showBookings(deepEqual([]))).once()
    verify(view.showMessage('You’re signed out.')).once()
  })

  it('handles auth recovery, sign-out, and sign-in notifications and returns unsubscribe', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<AccountPageView>()
    let authCallback: ((event: string, email: string | null) => void) | undefined
    const unsubscribe = jest.fn()
    when(backend.onAuthStateChange(anything())).thenCall((callback: (event: string, email: string | null) => void) => {
      authCallback = callback
      return unsubscribe
    })
    when(backend.getCurrentUserEmail()).thenResolve(null)
    when(backend.getMyBookings()).thenResolve([sampleBooking])

    const stop = new AccountPresenter(instance(view), { create: () => instance(backend) }).initialize()
    authCallback?.('PASSWORD_RECOVERY', 'customer@livingdawn.test')
    authCallback?.('SIGNED_OUT', null)
    authCallback?.('SIGNED_IN', 'customer@livingdawn.test')
    await new Promise((resolve) => setTimeout(resolve, 0))
    stop()

    verify(view.showPasswordResetForm(true)).once()
    verify(view.showMessage('Choose a new password to finish resetting your account.')).once()
    verify(view.showBookings(deepEqual([]))).twice()
    verify(view.showLoading(true)).once()
    verify(view.showBookings(deepEqual([sampleBooking]))).once()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })

  it('cancels a booking, reloads the account list, and clears the in-progress state', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<AccountPageView>()
    when(backend.cancelMyBooking('booking-1')).thenResolve()
    when(backend.getCurrentUserEmail()).thenResolve('customer@livingdawn.test')
    when(backend.getMyBookings()).thenResolve([sampleBooking])

    await new AccountPresenter(instance(view), { create: () => instance(backend) }).cancelBooking('booking-1')

    verify(backend.cancelMyBooking('booking-1')).once()
    verify(backend.getMyBookings()).once()
    verify(view.showCancellingBooking('booking-1')).once()
    verify(view.showCancellingBooking(null)).once()
    verify(view.showMessage('Your booking has been cancelled.')).once()
  })

  it('deletes a confirmed account and reports Edge Function errors without signing out', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<AccountPageView>()
    const confirmation = 'I agree to delete my account customer@livingdawn.test'
    when(backend.deleteMyAccount(confirmation)).thenResolve()
    await new AccountPresenter(instance(view), { create: () => instance(backend) }).deleteAccount(confirmation)
    verify(view.showDeletingAccount(true)).once()
    verify(view.showDeletingAccount(false)).once()
    verify(view.showEmail(null)).once()
    verify(view.showBookings(deepEqual([]))).once()
    verify(view.showMessage('Your account has been deleted.')).once()

    const failingBackend = mock<SupabaseService>()
    const failingView = mock<AccountPageView>()
    when(failingBackend.deleteMyAccount(confirmation)).thenReject(new Error('The deletion confirmation did not match.'))
    await new AccountPresenter(instance(failingView), { create: () => instance(failingBackend) }).deleteAccount(confirmation)
    verify(failingView.showError('The deletion confirmation did not match.')).once()
    verify(failingView.showEmail(null)).never()
    verify(failingView.showDeletingAccount(false)).once()
  })
})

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
    verify(view.showBookings(deepEqual({ upcoming: [sampleBooking], past: [] }))).once()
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
    verify(view.showBookings(deepEqual({ upcoming: [], past: [] }))).once()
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
    verify(view.showBookings(deepEqual({ upcoming: [], past: [] }))).twice()
    verify(view.showLoading(true)).once()
    verify(view.showBookings(deepEqual({ upcoming: [sampleBooking], past: [] }))).once()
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
    verify(view.showBookings(deepEqual({ upcoming: [], past: [] }))).once()
    verify(view.showMessage('Your account has been deleted.')).once()

    const failingBackend = mock<SupabaseService>()
    const failingView = mock<AccountPageView>()
    when(failingBackend.deleteMyAccount(confirmation)).thenReject(new Error('The deletion confirmation did not match.'))
    await new AccountPresenter(instance(failingView), { create: () => instance(failingBackend) }).deleteAccount(confirmation)
    verify(failingView.showError('The deletion confirmation did not match.')).once()
    verify(failingView.showEmail(null)).never()
    verify(failingView.showDeletingAccount(false)).once()
  })

  it('validates password changes and saves account preferences with normalized values', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<AccountPageView>()
    when(backend.updatePassword('new-password')).thenResolve()
    when(backend.updateMyAccountSettings(deepEqual({
      full_name: 'Taylor', phone: null, booking_notifications_enabled: true, email_list_enabled: false,
    }))).thenResolve()
    when(backend.getMyAccountProfile()).thenResolve(null)
    when(backend.getMyBookings()).thenResolve([])
    const presenter = new AccountPresenter(instance(view), { create: () => instance(backend) })

    await expect(presenter.changePassword('short', 'short')).resolves.toBe(false)
    await expect(presenter.changePassword('long-enough', 'different')).resolves.toBe(false)
    await expect(presenter.changePassword('new-password', 'new-password')).resolves.toBe(true)
    await expect(presenter.saveAccountSettings({
      full_name: '   ', phone: '', booking_notifications_enabled: false, email_list_enabled: false,
    })).resolves.toBe(false)
    await expect(presenter.saveAccountSettings({
      full_name: ' Taylor ', phone: '   ', booking_notifications_enabled: true, email_list_enabled: false,
    })).resolves.toBe(true)

    verify(view.showError('Use at least 8 characters for your new password.')).once()
    verify(view.showError('Those passwords don’t match.')).once()
    verify(backend.updateMyAccountSettings(deepEqual({
      full_name: 'Taylor', phone: null, booking_notifications_enabled: true, email_list_enabled: false,
    }))).once()
    verify(view.showProfileSaving(true)).once()
    verify(view.showProfileSaving(false)).once()
    verify(view.showMessage('Your account details and preferences have been saved.')).once()
  })

  it('reports account load and profile save failures and preserves presenter cleanup', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<AccountPageView>()
    when(backend.getCurrentUserEmail()).thenResolve('member@example.test')
    when(backend.getMyAccountProfile()).thenReject(new Error('profile unavailable'))
    when(backend.getMyBookings()).thenResolve([])
    await new AccountPresenter(instance(view), { create: () => instance(backend) }).load()
    verify(view.showError('profile unavailable')).once()
    verify(view.showLoading(false)).once()

    const failedSave = mock<SupabaseService>()
    const failedView = mock<AccountPageView>()
    when(failedSave.updateMyAccountSettings(anything())).thenReject(new Error('write denied'))
    await expect(new AccountPresenter(instance(failedView), { create: () => instance(failedSave) }).saveAccountSettings({
      full_name: 'Member', phone: '', booking_notifications_enabled: false, email_list_enabled: false,
    })).resolves.toBe(false)
    verify(failedView.showError('write denied')).once()
    verify(failedView.showProfileSaving(false)).once()

    const passwordFailure = mock<SupabaseService>()
    const passwordView = mock<AccountPageView>()
    when(passwordFailure.updatePassword('long-password')).thenReject(new Error('password rejected'))
    await expect(new AccountPresenter(instance(passwordView), { create: () => instance(passwordFailure) }).changePassword('long-password', 'long-password')).resolves.toBe(false)
    verify(passwordView.showError('password rejected')).once()
  })

  it('updates and removes coach photos while handling failures', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<AccountPageView>()
    when(backend.uploadMyCoachProfilePhoto(anything())).thenResolve()
    when(backend.removeMyCoachProfilePhoto()).thenResolve()
    when(backend.getMyAccountProfile()).thenResolve(null)
    const presenter = new AccountPresenter(instance(view), { create: () => instance(backend) })
    const file = new File(['portrait'], 'portrait.png', { type: 'image/png' })
    await expect(presenter.changeCoachProfilePhoto(file)).resolves.toBe(true)
    await expect(presenter.removeCoachProfilePhoto()).resolves.toBe(true)
    verify(view.showMessage('Your coach profile photo has been updated.')).once()
    verify(view.showMessage('Your coach profile photo has been removed.')).once()
    verify(view.showProfilePhotoSaving(true)).twice()
    verify(view.showProfilePhotoSaving(false)).twice()

    const failedBackend = mock<SupabaseService>()
    const failedView = mock<AccountPageView>()
    when(failedBackend.uploadMyCoachProfilePhoto(anything())).thenReject(new Error('photo denied'))
    when(failedBackend.removeMyCoachProfilePhoto()).thenReject(new Error('photo remove denied'))
    const failedPresenter = new AccountPresenter(instance(failedView), { create: () => instance(failedBackend) })
    await expect(failedPresenter.changeCoachProfilePhoto(file)).resolves.toBe(false)
    await expect(failedPresenter.removeCoachProfilePhoto()).resolves.toBe(false)
    verify(failedView.showError('photo denied')).once()
    verify(failedView.showError('photo remove denied')).once()
    verify(failedView.showProfilePhotoSaving(false)).twice()
  })

  it('surfaces auth failures and keeps cancellation cleanup after an error', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<AccountPageView>()
    when(backend.signIn('member@example.test', 'bad-password')).thenReject(new Error('bad credentials'))
    when(backend.signInWithGoogle()).thenReject(new Error('OAuth unavailable'))
    when(backend.sendMagicLink('member@example.test')).thenReject(new Error('mail unavailable'))
    when(backend.sendPasswordReset('member@example.test')).thenReject(new Error('reset unavailable'))
    when(backend.updatePassword('new-password')).thenResolve()
    when(backend.cancelMyBooking('booking-1')).thenReject(new Error('booking closed'))
    const presenter = new AccountPresenter(instance(view), { create: () => instance(backend) })
    await presenter.signIn('member@example.test', 'bad-password')
    await presenter.signInWithGoogle()
    await presenter.sendMagicLink('member@example.test')
    await presenter.sendPasswordReset('member@example.test')
    await presenter.updatePassword('new-password')
    await presenter.cancelBooking('booking-1')
    verify(view.showError('bad credentials')).once()
    verify(view.showError('OAuth unavailable')).once()
    verify(view.showError('mail unavailable')).once()
    verify(view.showError('reset unavailable')).once()
    verify(view.showPasswordResetForm(false)).once()
    verify(view.showCancellingBooking(null)).once()
    verify(view.showError('booking closed')).once()
  })
})

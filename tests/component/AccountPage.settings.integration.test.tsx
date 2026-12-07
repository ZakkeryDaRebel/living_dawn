/** @jest-environment jsdom */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { anything, deepEqual, instance, mock, verify, when } from 'ts-mockito'
import type { AccountProfile, Booking } from '../../src/model/types'
import type { SupabaseService } from '../../src/model/SupabaseService'
import { AccountPage } from '../../src/component/AccountPage'
import { UserInfoProvider } from '../../src/component/userInfo/UserInfoProvider'
import { useUserInfoActions } from '../../src/component/userInfo/UserInfoHooks'
import { AccountPresenter } from '../../src/presenter/AccountPresenter'

function EnableAuth() {
  const actions = useUserInfoActions()
  return <button onClick={() => actions.setSupabaseConnection(true)}>Enable auth</button>
}

function makeBooking(id: string, status: Booking['status'], start: string, hold?: string, serviceName = id): Booking {
  return {
    id, status, subtotal_cents: 2500, total_cents: 2500, currency: 'USD', created_at: '2026-01-01T00:00:00Z',
    hold_expires_at: hold ?? null,
    session: { id: `session-${id}`, starts_at: start, ends_at: start, service: { name: serviceName } },
  }
}

const coachProfile: AccountProfile = {
  user_id: 'coach-1', full_name: 'Coach Taylor', phone: '555-0100',
  booking_notifications_enabled: false, email_list_enabled: false, is_coach: true,
  profile_image_url: 'https://images.test/coach.png',
}

describe('AccountPage account settings and booking history integration', () => {
  it('saves profile preferences, changes password, and manages an optional coach photo', async () => {
    const backend = mock<SupabaseService>()
    when(backend.onAuthStateChange(anything())).thenReturn(() => undefined)
    when(backend.getCurrentUserEmail()).thenResolve('coach@example.test')
    when(backend.getMyAccountProfile()).thenResolve(coachProfile)
    when(backend.getMyBookings()).thenResolve([])
    when(backend.updateMyAccountSettings(deepEqual({
      full_name: 'Taylor New', phone: '555-0111', booking_notifications_enabled: true, email_list_enabled: true,
    }))).thenResolve()
    when(backend.updatePassword('a-new-password')).thenResolve()
    when(backend.uploadMyCoachProfilePhoto(anything())).thenResolve()
    when(backend.removeMyCoachProfilePhoto()).thenResolve()
    when(backend.getMyAccountProfile()).thenResolve(coachProfile)

    render(<UserInfoProvider><EnableAuth /><AccountPage presenterFactory={(view) => new AccountPresenter(view, { create: () => instance(backend) })} /></UserInfoProvider>)
    fireEvent.click(screen.getByRole('button', { name: 'Enable auth' }))
    expect(await screen.findByRole('heading', { name: 'Welcome, Coach Taylor' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Coach Taylor profile' })).toHaveAttribute('src', coachProfile.profile_image_url)

    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Taylor New' } })
    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: '555-0111' } })
    fireEvent.click(screen.getByLabelText('Email notifications about my bookings'))
    fireEvent.click(screen.getByLabelText('Join the Living Dawn email list'))
    fireEvent.click(screen.getByRole('button', { name: 'Save account details' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Your account details and preferences have been saved.')
    verify(backend.updateMyAccountSettings(deepEqual({
      full_name: 'Taylor New', phone: '555-0111', booking_notifications_enabled: true, email_list_enabled: true,
    }))).once()

    fireEvent.click(screen.getByRole('button', { name: 'Change password' }))
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'a-new-password' } })
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'not-the-same' } })
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Those passwords don’t match.')
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'a-new-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }))
    await waitFor(() => expect(screen.queryByLabelText('Confirm new password')).not.toBeInTheDocument())
    expect(screen.getByRole('status')).toHaveTextContent('Your password has been updated.')
    verify(backend.updatePassword('a-new-password')).once()

    const file = new File(['portrait'], 'portrait.png', { type: 'image/png' })
    fireEvent.change(screen.getByLabelText('Choose a new photo'), { target: { files: [file] } })
    expect(await screen.findByRole('status')).toHaveTextContent('Your coach profile photo has been updated.')
    verify(backend.uploadMyCoachProfilePhoto(anything())).once()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove current photo' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Your coach profile photo has been removed.')
    verify(backend.removeMyCoachProfilePhoto()).once()
  })

  it('separates future and past bookings, including expired holds and records without sessions', async () => {
    const backend = mock<SupabaseService>()
    const now = Date.now()
    const bookings = [
      makeBooking('future-confirmed', 'confirmed', new Date(now + 86_400_000).toISOString(), undefined, 'Future Yoga'),
      makeBooking('future-pending', 'pending_payment', new Date(now + 172_800_000).toISOString(), new Date(now + 3600_000).toISOString(), 'Pending Yoga'),
      makeBooking('expired-pending', 'pending_payment', new Date(now + 259_200_000).toISOString(), new Date(now - 3600_000).toISOString(), 'Expired Yoga'),
      makeBooking('cancelled', 'cancelled', new Date(now + 345_600_000).toISOString(), undefined, 'Cancelled Yoga'),
      makeBooking('past', 'confirmed', new Date(now - 86_400_000).toISOString(), undefined, 'Past Yoga'),
    ]
    bookings.push({ id: 'no-session', status: 'pending_payment', subtotal_cents: 0, total_cents: 0, currency: 'USD', created_at: '', session: null })
    when(backend.onAuthStateChange(anything())).thenReturn(() => undefined)
    when(backend.getCurrentUserEmail()).thenResolve('member@example.test')
    when(backend.getMyAccountProfile()).thenResolve({ ...coachProfile, is_coach: false, profile_image_url: null })
    when(backend.getMyBookings()).thenResolve(bookings)

    render(<UserInfoProvider><EnableAuth /><AccountPage presenterFactory={(view) => new AccountPresenter(view, { create: () => instance(backend) })} /></UserInfoProvider>)
    fireEvent.click(screen.getByRole('button', { name: 'Enable auth' }))
    expect(await screen.findByRole('heading', { name: 'Welcome, Coach Taylor' })).toBeInTheDocument()
    await waitFor(() => expect(document.querySelectorAll('.account-card > .booking-list .booking-row')).toHaveLength(2))
    expect(screen.getByRole('heading', { name: 'Your bookings' })).toBeInTheDocument()
    const upcomingRows = document.querySelectorAll('.account-card > .booking-list .booking-row')
    expect(upcomingRows).toHaveLength(2)
    expect(upcomingRows[0]).toHaveTextContent('Future Yoga')
    expect(upcomingRows[1]).toHaveTextContent('Pending Yoga')
    expect(screen.queryByRole('heading', { name: 'Coach profile photo' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByText(/Past bookings/))
    expect(screen.getByText('Past Yoga')).toBeInTheDocument()
    expect(screen.getByText('Expired Yoga')).toBeInTheDocument()
    expect(screen.getByText('Cancelled Yoga')).toBeInTheDocument()
    expect(screen.getByText('Time to be confirmed')).toBeInTheDocument()
  })
})

import { supabaseServiceFactory } from '../model/SupabaseService'
import type { ServicePort } from '../model/Service'
import type { ServiceFactory } from '../model/ServiceFactory'
import type { SupabaseService } from '../model/SupabaseService'
import type { AccountProfile, Booking } from '../model/types'
import { Presenter, type View } from './Presenter'

export type AccountBackend = ServicePort<SupabaseService,
  'onAuthStateChange' | 'getCurrentUserEmail' | 'getMyBookings' | 'getMyAccountProfile' | 'updateMyAccountSettings' |
  'uploadMyCoachProfilePhoto' | 'removeMyCoachProfilePhoto' | 'cancelMyBooking' | 'deleteMyAccount' |
  'signIn' | 'signUp' | 'signInWithGoogle' | 'sendMagicLink' | 'sendPasswordReset' | 'updatePassword' | 'signOut'>

export type AccountBookingSections = { upcoming: Booking[]; past: Booking[] }

export interface AccountPageView extends View {
  showEmail(email: string | null): void
  showBookings(sections: AccountBookingSections): void
  showAccountProfile(profile: AccountProfile | null): void
  showLoading(loading: boolean): void
  showProfileSaving(saving: boolean): void
  showProfilePhotoSaving(saving: boolean): void
  showMessage(message: string): void
  showPasswordResetForm(show: boolean): void
  showCancellingBooking(bookingId: string | null): void
  showDeletingAccount(deleting: boolean): void
}

export class AccountPresenter extends Presenter<AccountPageView, AccountBackend> {
  private bookings: Booking[] = []

  constructor(view: AccountPageView, serviceFactory: ServiceFactory<AccountBackend> = supabaseServiceFactory) {
    super(view, serviceFactory)
  }

  initialize(): () => void {
    const unsubscribe = this.service.onAuthStateChange((event, email) => {
      this.view.showEmail(email)
      if (event === 'PASSWORD_RECOVERY') {
        this.view.showPasswordResetForm(true)
        this.view.showMessage('Choose a new password to finish resetting your account.')
      }
      if (event === 'SIGNED_OUT') {
        this.bookings = []
        this.showBookingSections()
        this.view.showAccountProfile(null)
      }
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        queueMicrotask(() => { if (email) void this.loadAccountData() })
      }
    })
    void this.load()
    const timer = setInterval(() => this.showBookingSections(), 60_000)
    return () => {
      unsubscribe()
      clearInterval(timer)
    }
  }

  async load(): Promise<void> {
    const email = await this.doFailureReportingOperation(
      () => this.service.getCurrentUserEmail(), undefined, 'your account session',
    )
    if (email === undefined) return
    this.view.showEmail(email)
    if (email) await this.loadAccountData()
    else {
      this.bookings = []
      this.showBookingSections()
      this.view.showAccountProfile(null)
    }
  }

  private async loadAccountData(): Promise<void> {
    this.view.showLoading(true)
    const accountData = await this.doFailureReportingOperation(
      async () => {
        const [profile, bookings] = await Promise.all([
          this.service.getMyAccountProfile(),
          this.service.getMyBookings(),
        ])
        return { profile, bookings }
      },
      () => this.view.showLoading(false),
      'your account information',
    )
    if (accountData) {
      this.view.showAccountProfile(accountData.profile)
      this.bookings = accountData.bookings
      this.showBookingSections()
    }
  }

  private showBookingSections(now = Date.now()): void {
    const isUpcoming = (booking: Booking): boolean => (booking.status === 'confirmed'
      || (booking.status === 'pending_payment' && (!booking.hold_expires_at || new Date(booking.hold_expires_at).getTime() > now)))
      && Boolean(booking.session && new Date(booking.session.starts_at).getTime() > now)
    const upcoming = this.bookings.filter(isUpcoming)
      .sort((a, b) => a.session!.starts_at.localeCompare(b.session!.starts_at))
    const past = this.bookings.filter((booking) => !isUpcoming(booking))
      .sort((a, b) => (b.session?.starts_at ?? '').localeCompare(a.session?.starts_at ?? ''))
    this.view.showBookings({ upcoming, past })
  }

  async signIn(email: string, password: string): Promise<void> {
    await this.doFailureReportingOperation(async () => {
      await this.service.signIn(email, password)
      this.view.showMessage('You’re signed in.')
    }, undefined, 'your sign-in request')
  }

  async signUp(name: string, email: string, password: string): Promise<void> {
    await this.doFailureReportingOperation(async () => {
      const confirmedImmediately = await this.service.signUp(name, email, password)
      this.view.showMessage(confirmedImmediately
        ? 'Your account is ready.'
        : 'Check your email for a verification link. You can sign in after confirming your address.')
    }, undefined, 'your registration')
  }

  async signInWithGoogle(): Promise<void> {
    await this.doFailureReportingOperation(
      () => this.service.signInWithGoogle(), undefined, 'Google sign-in',
    )
  }

  async sendMagicLink(email: string): Promise<void> {
    await this.doFailureReportingOperation(async () => {
      await this.service.sendMagicLink(email)
      this.view.showMessage('If an account exists for that address, a sign-in link is on its way.')
    }, undefined, 'your sign-in link')
  }

  async sendPasswordReset(email: string): Promise<void> {
    await this.doFailureReportingOperation(async () => {
      await this.service.sendPasswordReset(email)
      this.view.showMessage('If an account exists for that address, a password reset link is on its way.')
    }, undefined, 'your password reset request')
  }

  async updatePassword(password: string): Promise<void> {
    await this.doFailureReportingOperation(async () => {
      await this.service.updatePassword(password)
      this.view.showPasswordResetForm(false)
      this.view.showMessage('Your password has been updated.')
    }, undefined, 'your password update')
  }

  async changePassword(password: string, confirmation: string): Promise<boolean> {
    if (password.length < 8) {
      this.view.showError('Use at least 8 characters for your new password.')
      return false
    }
    if (password !== confirmation) {
      this.view.showError('Those passwords don’t match.')
      return false
    }
    const saved = await this.doFailureReportingOperation(async () => {
      await this.service.updatePassword(password)
      this.view.showMessage('Your password has been updated.')
      return true
    }, undefined, 'your password update')
    return saved ?? false
  }

  async saveAccountSettings(settings: {
    full_name: string
    phone: string
    booking_notifications_enabled: boolean
    email_list_enabled: boolean
  }): Promise<boolean> {
    const fullName = settings.full_name.trim()
    if (!fullName) {
      this.view.showError('Enter your name.')
      return false
    }
    this.view.showProfileSaving(true)
    const saved = await this.doFailureReportingOperation(async () => {
      await this.service.updateMyAccountSettings({
        ...settings,
        full_name: fullName,
        phone: settings.phone.trim() || null,
      })
      await this.loadAccountData()
      this.view.showMessage('Your account details and preferences have been saved.')
      return true
    }, () => this.view.showProfileSaving(false), 'your account settings')
    return saved ?? false
  }

  async changeCoachProfilePhoto(file: File): Promise<boolean> {
    this.view.showProfilePhotoSaving(true)
    const saved = await this.doFailureReportingOperation(async () => {
      await this.service.uploadMyCoachProfilePhoto(file)
      this.view.showAccountProfile(await this.service.getMyAccountProfile())
      this.view.showMessage('Your coach profile photo has been updated.')
      return true
    }, () => this.view.showProfilePhotoSaving(false), 'your coach profile photo')
    return saved ?? false
  }

  async removeCoachProfilePhoto(): Promise<boolean> {
    this.view.showProfilePhotoSaving(true)
    const removed = await this.doFailureReportingOperation(async () => {
      await this.service.removeMyCoachProfilePhoto()
      this.view.showAccountProfile(await this.service.getMyAccountProfile())
      this.view.showMessage('Your coach profile photo has been removed.')
      return true
    }, () => this.view.showProfilePhotoSaving(false), 'your coach profile photo')
    return removed ?? false
  }

  async cancelBooking(bookingId: string): Promise<void> {
    this.view.showCancellingBooking(bookingId)
    await this.doFailureReportingOperation(async () => {
      await this.service.cancelMyBooking(bookingId)
      await this.load()
      this.view.showMessage('Your booking has been cancelled.')
    }, () => this.view.showCancellingBooking(null), 'your booking cancellation')
  }

  async deleteAccount(confirmation: string): Promise<void> {
    this.view.showDeletingAccount(true)
    await this.doFailureReportingOperation(async () => {
      await this.service.deleteMyAccount(confirmation)
      this.view.showEmail(null)
      this.bookings = []
      this.showBookingSections()
      this.view.showAccountProfile(null)
      this.view.showMessage('Your account has been deleted.')
    }, () => this.view.showDeletingAccount(false), 'your account deletion')
  }

  async signOut(): Promise<void> {
    await this.doFailureReportingOperation(async () => {
      await this.service.signOut()
      this.view.showEmail(null)
      this.bookings = []
      this.showBookingSections()
      this.view.showAccountProfile(null)
      this.view.showMessage('You’re signed out.')
    }, undefined, 'sign-out')
  }
}

export type AccountPresenterFactory = (view: AccountPageView) => AccountPresenter

export const defaultAccountPresenterFactory: AccountPresenterFactory = (view) => new AccountPresenter(view)

import { supabaseServiceFactory } from '../model/SupabaseService'
import type { ServicePort } from '../model/Service'
import type { ServiceFactory } from '../model/ServiceFactory'
import type { SupabaseService } from '../model/SupabaseService'
import type { Booking } from '../model/types'
import { Presenter, type View } from './Presenter'

export type AccountBackend = ServicePort<SupabaseService,
  'onAuthStateChange' | 'getCurrentUserEmail' | 'getMyBookings' | 'cancelMyBooking' | 'deleteMyAccount' |
  'signIn' | 'signUp' | 'signInWithGoogle' | 'sendMagicLink' | 'sendPasswordReset' | 'updatePassword' | 'signOut'>

export interface AccountPageView extends View {
  showEmail(email: string | null): void
  showBookings(bookings: Booking[]): void
  showLoading(loading: boolean): void
  showMessage(message: string): void
  showPasswordResetForm(show: boolean): void
  showCancellingBooking(bookingId: string | null): void
  showDeletingAccount(deleting: boolean): void
}

export class AccountPresenter extends Presenter<AccountPageView, AccountBackend> {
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
      if (event === 'SIGNED_OUT') this.view.showBookings([])
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        queueMicrotask(() => { void this.loadBookings(email) })
      }
    })
    void this.load()
    return unsubscribe
  }

  async load(): Promise<void> {
    const email = await this.doFailureReportingOperation(
      () => this.service.getCurrentUserEmail(), undefined, 'your account session',
    )
    if (email === undefined) return
    this.view.showEmail(email)
    if (email) await this.loadBookings(email)
    else this.view.showBookings([])
  }

  private async loadBookings(email: string | null): Promise<void> {
    if (!email) {
      this.view.showBookings([])
      return
    }
    this.view.showLoading(true)
    const bookings = await this.doFailureReportingOperation(
      () => this.service.getMyBookings(),
      () => this.view.showLoading(false),
      'your bookings',
    )
    if (bookings) this.view.showBookings(bookings)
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
      this.view.showBookings([])
      this.view.showMessage('Your account has been deleted.')
    }, () => this.view.showDeletingAccount(false), 'your account deletion')
  }

  async signOut(): Promise<void> {
    await this.doFailureReportingOperation(async () => {
      await this.service.signOut()
      this.view.showEmail(null)
      this.view.showBookings([])
      this.view.showMessage('You’re signed out.')
    }, undefined, 'sign-out')
  }
}

export type AccountPresenterFactory = (view: AccountPageView) => AccountPresenter

export const defaultAccountPresenterFactory: AccountPresenterFactory = (view) => new AccountPresenter(view)

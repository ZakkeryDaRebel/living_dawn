import { supabaseService } from '../model/SupabaseService'
import type { Booking } from '../model/types'

export interface AccountPageView {
  showEmail(email: string | null): void
  showBookings(bookings: Booking[]): void
  showLoading(loading: boolean): void
  showMessage(message: string): void
  showError(message: string): void
  showPasswordResetForm(show: boolean): void
}

export class AccountPresenter {
  private readonly view: AccountPageView

  constructor(view: AccountPageView) {
    this.view = view
  }

  initialize(): () => void {
    const unsubscribe = supabaseService.onAuthStateChange((event, email) => {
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
    try {
      const email = await supabaseService.getCurrentUserEmail()
      this.view.showEmail(email)
      if (email) await this.loadBookings(email)
    } catch (error) {
      this.view.showError(this.messageFor(error, 'Could not restore your account session.'))
    }
  }

  private async loadBookings(email: string | null): Promise<void> {
    if (!email) {
      this.view.showBookings([])
      return
    }
    this.view.showLoading(true)
    try {
      this.view.showBookings(await supabaseService.getMyBookings())
    } catch (error) {
      this.view.showError(this.messageFor(error, 'Could not load your bookings.'))
    } finally {
      this.view.showLoading(false)
    }
  }

  async signIn(email: string, password: string): Promise<void> {
    try {
      await supabaseService.signIn(email, password)
      this.view.showMessage('You’re signed in.')
    } catch (error) {
      this.view.showError(this.messageFor(error, 'Could not sign in.'))
    }
  }

  async signUp(name: string, email: string, password: string): Promise<void> {
    try {
      const confirmedImmediately = await supabaseService.signUp(name, email, password)
      this.view.showMessage(confirmedImmediately
        ? 'Your account is ready.'
        : 'Check your email for a verification link. You can sign in after confirming your address.')
    } catch (error) {
      this.view.showError(this.messageFor(error, 'Could not create your account.'))
    }
  }

  async signInWithGoogle(): Promise<void> {
    try {
      await supabaseService.signInWithGoogle()
    } catch (error) {
      this.view.showError(this.messageFor(error, 'Google sign-in is unavailable. Check that Google is enabled in Supabase Auth.'))
    }
  }

  async sendMagicLink(email: string): Promise<void> {
    try {
      await supabaseService.sendMagicLink(email)
      this.view.showMessage('If an account exists for that address, a sign-in link is on its way.')
    } catch (error) {
      this.view.showError(this.messageFor(error, 'Could not send a sign-in link.'))
    }
  }

  async sendPasswordReset(email: string): Promise<void> {
    try {
      await supabaseService.sendPasswordReset(email)
      this.view.showMessage('If an account exists for that address, a password reset link is on its way.')
    } catch (error) {
      this.view.showError(this.messageFor(error, 'Could not send a password reset link.'))
    }
  }

  async updatePassword(password: string): Promise<void> {
    try {
      await supabaseService.updatePassword(password)
      this.view.showPasswordResetForm(false)
      this.view.showMessage('Your password has been updated.')
    } catch (error) {
      this.view.showError(this.messageFor(error, 'Could not update your password.'))
    }
  }

  async signOut(): Promise<void> {
    try {
      await supabaseService.signOut()
      this.view.showEmail(null)
      this.view.showBookings([])
      this.view.showMessage('You’re signed out.')
    } catch (error) {
      this.view.showError(this.messageFor(error, 'Could not sign out.'))
    }
  }

  private messageFor(error: unknown, fallback: string): string {
    return error instanceof Error ? error.message : fallback
  }
}

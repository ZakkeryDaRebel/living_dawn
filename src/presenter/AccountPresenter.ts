import { supabaseService } from '../model/SupabaseService'
import type { Booking } from '../model/types'

export interface AccountPageView {
  showEmail(email: string | null): void
  showBookings(bookings: Booking[]): void
  showLoading(loading: boolean): void
  showMessage(message: string): void
  showError(message: string): void
}

export class AccountPresenter {
  private readonly view: AccountPageView

  constructor(view: AccountPageView) {
    this.view = view
  }

  async load(): Promise<void> {
    this.view.showEmail(supabaseService.currentUserEmail)
    if (!supabaseService.currentUserEmail) return
    this.view.showLoading(true)
    try {
      this.view.showBookings(await supabaseService.getMyBookings())
    } catch (error) {
      this.view.showError(error instanceof Error ? error.message : 'Could not load your bookings.')
    } finally {
      this.view.showLoading(false)
    }
  }

  async signIn(email: string, password: string): Promise<void> {
    try {
      await supabaseService.signIn(email, password)
      await this.load()
      this.view.showMessage('You’re signed in.')
    } catch (error) {
      this.view.showError(error instanceof Error ? error.message : 'Could not sign in.')
    }
  }

  async signUp(name: string, email: string, password: string): Promise<void> {
    try {
      const signedIn = await supabaseService.signUp(name, email, password)
      if (signedIn) await this.load()
      this.view.showMessage(signedIn ? 'Your account is ready.' : 'Check your email to confirm your account, then sign in.')
    } catch (error) {
      this.view.showError(error instanceof Error ? error.message : 'Could not create your account.')
    }
  }

  async signOut(): Promise<void> {
    supabaseService.signOut()
    this.view.showEmail(null)
    this.view.showBookings([])
    this.view.showMessage('You’re signed out.')
  }
}

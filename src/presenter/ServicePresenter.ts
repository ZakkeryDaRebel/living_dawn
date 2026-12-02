import { supabaseService } from '../model/SupabaseService'
import type { ServiceListing } from '../model/types'

export interface ServicePageView {
  showLoading(loading: boolean): void
  showServices(services: ServiceListing[]): void
  showError(message: string): void
  showNotice(message: string): void
  showBookingState(sessionId: string | null): void
}

export class ServicePresenter {
  private readonly view: ServicePageView

  constructor(view: ServicePageView) {
    this.view = view
  }

  async load(): Promise<void> {
    this.view.showLoading(true)
    try {
      this.view.showServices(await supabaseService.getServices())
    } catch (error) {
      this.view.showError(error instanceof Error ? error.message : 'Could not load the calendar.')
    } finally {
      this.view.showLoading(false)
    }
  }

  async book(sessionId: string): Promise<void> {
    this.view.showBookingState(sessionId)
    try {
      await supabaseService.reserveSession(sessionId, 0, 'cash')
      this.view.showNotice('Your spot is reserved. Payment can be arranged with your coach.')
      await this.load()
    } catch (error) {
      this.view.showError(error instanceof Error ? error.message : 'Could not reserve that spot.')
    } finally {
      this.view.showBookingState(null)
    }
  }
}

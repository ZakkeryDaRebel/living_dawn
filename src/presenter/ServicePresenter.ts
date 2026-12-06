import { supabaseServiceFactory } from '../model/SupabaseService'
import type { ServiceFactory } from '../model/ServiceFactory'
import type { ServicePort } from '../model/Service'
import type { SupabaseService } from '../model/SupabaseService'
import type { ServiceListing } from '../model/types'
import { Presenter, type View } from './Presenter'

export type ServiceBackend = ServicePort<SupabaseService, 'getServices' | 'reserveSession'> &
  Partial<Pick<SupabaseService, 'onSessionAvailabilityChange'>>

export interface ServicePageView extends View {
  showLoading(loading: boolean): void
  showServices(services: ServiceListing[]): void
  showNotice(message: string): void
  showBookingState(sessionId: string | null): void
}

export class ServicePresenter extends Presenter<ServicePageView, ServiceBackend> {
  constructor(view: ServicePageView, serviceFactory: ServiceFactory<ServiceBackend> = supabaseServiceFactory) {
    super(view, serviceFactory)
  }

  async load(showLoading = true): Promise<void> {
    if (showLoading) this.view.showLoading(true)
    await this.doFailureReportingOperation(
      async () => this.view.showServices(await this.service.getServices()),
      () => { if (showLoading) this.view.showLoading(false) },
      'the calendar',
    )
  }

  initialize(): () => void {
    const unsubscribe = this.service.onSessionAvailabilityChange?.(() => { void this.load(false) })
    const refreshTimer = setInterval(() => { void this.load(false) }, 30_000)
    void this.load()
    return () => {
      unsubscribe?.()
      clearInterval(refreshTimer)
    }
  }

  async book(sessionId: string): Promise<void> {
    this.view.showBookingState(sessionId)
    await this.doFailureReportingOperation(async () => {
      await this.service.reserveSession(sessionId, 0, 'cash')
      this.view.showNotice('Your spot is reserved. Payment can be arranged with your coach.')
      await this.load()
    }, () => this.view.showBookingState(null), 'your session reservation')
  }
}

export type ServicePresenterFactory = (view: ServicePageView) => ServicePresenter

export const defaultServicePresenterFactory: ServicePresenterFactory = (view) => new ServicePresenter(view)

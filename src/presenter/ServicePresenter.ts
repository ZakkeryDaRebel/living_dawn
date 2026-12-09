import { supabaseServiceFactory } from '../model/SupabaseService'
import type { ServiceFactory } from '../model/ServiceFactory'
import type { ServicePort } from '../model/Service'
import type { SupabaseService } from '../model/SupabaseService'
import type { AppointmentSlot, ServiceListing, SiteContentBlock } from '../model/types'
import { Presenter, type View } from './Presenter'

export type ServiceBackend = ServicePort<SupabaseService, 'getServices' | 'reserveSession' | 'getPublicAppointmentAvailability' | 'reserveAppointment'> &
  Partial<Pick<SupabaseService, 'onSessionAvailabilityChange' | 'getPublishedSiteContent'>>

export interface ServicePageView extends View {
  showLoading(loading: boolean): void
  showServices(services: ServiceListing[]): void
  showHomeContent?(content: SiteContentBlock[]): void
  showNotice(message: string): void
  showBookingState(sessionId: string | null): void
  showAppointmentSlots(slots: AppointmentSlot[]): void
  showAppointmentLoading(loading: boolean): void
}

export class ServicePresenter extends Presenter<ServicePageView, ServiceBackend> {
  private activeAppointmentRequest: { serviceId: string; fromDate: string; throughDate: string } | null = null
  private appointmentRequestId = 0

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
    if (this.service.getPublishedSiteContent && this.view.showHomeContent) {
      await this.doFailureReportingOperation(
        async () => this.view.showHomeContent?.(await this.service.getPublishedSiteContent!('home')),
        undefined,
        'homepage content',
      )
    }
  }

  initialize(): () => void {
    const refresh = () => {
      void this.load(false)
      if (this.activeAppointmentRequest) {
        const { serviceId, fromDate, throughDate } = this.activeAppointmentRequest
        void this.loadAppointmentAvailability(serviceId, fromDate, throughDate)
      }
    }
    const unsubscribe = this.service.onSessionAvailabilityChange?.(refresh)
    const refreshTimer = setInterval(refresh, 30_000)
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

  async loadAppointmentAvailability(serviceId: string, fromDate: string, throughDate: string, showLoading = false): Promise<void> {
    const requestId = ++this.appointmentRequestId
    this.activeAppointmentRequest = { serviceId, fromDate, throughDate }
    if (showLoading) this.view.showAppointmentLoading(true)
    await this.doFailureReportingOperation(
      async () => {
        const slots = await this.service.getPublicAppointmentAvailability(serviceId, fromDate, throughDate)
        if (requestId === this.appointmentRequestId) this.view.showAppointmentSlots(slots)
      },
      () => { if (showLoading && requestId === this.appointmentRequestId) this.view.showAppointmentLoading(false) },
      'one-on-one appointment availability',
    )
  }

  async bookAppointment(serviceId: string, slot: AppointmentSlot): Promise<void> {
    const request = this.activeAppointmentRequest
    const bookingKey = `appointment:${serviceId}:${slot.starts_at}`
    this.view.showBookingState(bookingKey)
    await this.doFailureReportingOperation(async () => {
      await this.service.reserveAppointment(serviceId, slot.local_date, slot.starts_at)
      this.view.showNotice('Your appointment is reserved. Payment and location can be arranged with your coach.')
      if (request?.serviceId === serviceId) {
        await this.loadAppointmentAvailability(serviceId, request.fromDate, request.throughDate)
      }
      await this.load(false)
    }, () => this.view.showBookingState(null), 'your appointment reservation')
  }
}

export type ServicePresenterFactory = (view: ServicePageView) => ServicePresenter

export const defaultServicePresenterFactory: ServicePresenterFactory = (view) => new ServicePresenter(view)

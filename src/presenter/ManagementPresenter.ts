import { supabaseServiceFactory } from '../model/SupabaseService'
import type { ServicePort } from '../model/Service'
import type { ServiceFactory } from '../model/ServiceFactory'
import type { SupabaseService } from '../model/SupabaseService'
import type {
  AvailabilityOverride,
  CoachProfile,
  ManagerAccess,
  ManagerDashboardData,
  ServiceListing,
  Session,
  WeeklyAvailability,
} from '../model/types'
import { emptyManagerDashboard } from '../model/types'
import { Presenter, type View } from './Presenter'

export interface ManagementPageView extends View {
  showAccess(access: ManagerAccess): void
  showCoachOptions(coaches: CoachProfile[]): void
  showSelectedCoach(coachId: string): void
  showDashboard(data: ManagerDashboardData): void
  showBusy(busy: boolean): void
  showMessage(message: string): void
}

export type ServiceFormInput = {
  name: string
  description: string
  type: ServiceListing['service_type']
  price: string
  duration: string
  published: boolean
  active: boolean
}

export type SessionFormInput = {
  serviceId: string
  startsAt: string
  endsAt: string
  location: string
  capacity: string
  priceOverride: string
  status: Session['status']
}

export type WeeklyHoursFormInput = {
  dayOfWeek: string
  startTime: string
  endTime: string
  effectiveFrom: string
  effectiveUntil: string
  timeZone: string
  isActive: boolean
}

export type AvailabilityOverrideFormInput = {
  from: string
  through: string
  type: AvailabilityOverride['override_type']
  startTime: string
  endTime: string
}

type ManagementBackend = ServicePort<SupabaseService,
  'onAuthStateChange' | 'getManagerAccess' | 'getManagerCoachOptions' | 'getManagerDashboard' |
  'createManagedService' | 'updateManagedService' | 'createManagedSession' | 'updateManagedSession' |
  'createWeeklyAvailability' | 'updateWeeklyAvailability' | 'deleteWeeklyAvailability' |
  'createAvailabilityOverrides' | 'deleteAvailabilityOverride'>

type NewService = Omit<ServiceListing, 'id' | 'coach_id' | 'sessions'> & { is_published: boolean; is_active: boolean }
type NewSession = Omit<Session, 'id' | 'status'> & { status?: Session['status']; price_override_cents?: number | null }

const validServiceTypes = new Set<ServiceListing['service_type']>(['group_class', 'appointment'])
const validSessionStatuses = new Set<Session['status']>(['open', 'cancelled', 'completed'])
const validOverrideTypes = new Set<AvailabilityOverride['override_type']>(['remove_time', 'add_time', 'replace_day', 'day_off'])

export class ManagementPresenter extends Presenter<ManagementPageView, ManagementBackend> {
  private access: ManagerAccess = { userId: null, coachId: null, isCoach: false, isAdmin: false }
  private selectedCoachId: string | null = null

  constructor(view: ManagementPageView, serviceFactory: ServiceFactory<ManagementBackend> = supabaseServiceFactory) {
    super(view, serviceFactory)
  }

  initialize(): () => void {
    const unsubscribe = this.service.onAuthStateChange(() => {
      queueMicrotask(() => { void this.load() })
    })
    void this.load()
    return unsubscribe
  }

  async load(preferredCoachId?: string): Promise<void> {
    this.view.showBusy(true)
    await this.doFailureReportingOperation(async () => {
      this.access = await this.service.getManagerAccess()
      this.view.showAccess(this.access)
      if (!this.access.isCoach && !this.access.isAdmin) {
        this.selectedCoachId = null
        this.view.showSelectedCoach('')
        this.view.showDashboard(emptyManagerDashboard)
        return
      }

      let options: CoachProfile[] = []
      if (this.access.isAdmin) {
        options = await this.service.getManagerCoachOptions()
        this.view.showCoachOptions(options)
      }
      const validSelection = preferredCoachId
        ?? (this.access.isCoach ? this.access.coachId : this.selectedCoachId)
      const selected = options.find((coach) => coach.profile_id === validSelection)?.profile_id
        ?? (this.access.isCoach ? this.access.coachId : options[0]?.profile_id)
      this.selectedCoachId = selected ?? null
      this.view.showSelectedCoach(this.selectedCoachId ?? '')
      if (this.selectedCoachId) this.view.showDashboard(await this.service.getManagerDashboard(this.selectedCoachId))
      else this.view.showDashboard(emptyManagerDashboard)
    }, () => this.view.showBusy(false), 'Coach Studio')
  }

  async selectCoach(coachId: string): Promise<void> {
    if (!this.access.isAdmin || !coachId) return
    this.selectedCoachId = coachId
    await this.load(coachId)
  }

  async createService(input: ServiceFormInput): Promise<boolean> {
    const service = this.toService(input)
    if (!service) return false
    return this.run((coachId) => this.service.createManagedService(coachId, service), 'Service created.')
  }

  async updateService(id: string, input: ServiceFormInput): Promise<boolean> {
    const service = this.toService(input)
    if (!service) return false
    return this.run(() => this.service.updateManagedService(id, service), 'Service updated.')
  }

  async createSession(input: SessionFormInput): Promise<void> {
    const session = this.toSession(input)
    if (!session) return
    await this.run(() => this.service.createManagedSession(session), 'Session added to the calendar.')
  }

  async updateSession(id: string, input: SessionFormInput): Promise<void> {
    const session = this.toSession(input)
    if (!session) return
    const changes = {
      starts_at: session.starts_at,
      ends_at: session.ends_at,
      location: session.location,
      capacity: session.capacity,
      status: session.status,
      price_override_cents: session.price_override_cents,
    }
    await this.run(() => this.service.updateManagedSession(id, changes), 'Session updated.')
  }

  async createWeeklyAvailability(input: WeeklyHoursFormInput): Promise<void> {
    const hours = this.toWeeklyHours(input)
    if (!hours) return
    await this.run((coachId) => this.service.createWeeklyAvailability({ ...hours, coach_id: coachId }), 'Weekly hours added.')
  }

  async updateWeeklyAvailability(id: string, input: WeeklyHoursFormInput): Promise<void> {
    const hours = this.toWeeklyHours(input)
    if (!hours) return
    await this.run(() => this.service.updateWeeklyAvailability(id, hours), 'Weekly hours updated.')
  }

  async deleteWeeklyAvailability(id: string): Promise<void> {
    await this.run(() => this.service.deleteWeeklyAvailability(id), 'Weekly hours removed.')
  }

  async createOverrides(input: AvailabilityOverrideFormInput): Promise<void> {
    const overrides = this.toOverrides(input)
    if (!overrides) return
    await this.run((coachId) => this.service.createAvailabilityOverrides(
      overrides.map((override) => ({ ...override, coach_id: coachId })),
    ), 'Calendar changes saved.')
  }

  async deleteOverride(id: string): Promise<void> {
    await this.run(() => this.service.deleteAvailabilityOverride(id), 'Calendar change removed.')
  }

  private toService(input: ServiceFormInput): NewService | null {
    const name = input.name.trim()
    const price = this.parseCents(input.price, false)
    const duration = Number(input.duration)
    if (!name) return this.invalid('Enter a service name.')
    if (!validServiceTypes.has(input.type)) return this.invalid('Choose a valid service type.')
    if (price === null) return this.invalid('Enter a valid non-negative service price.')
    if (input.type === 'appointment' && ![30, 60].includes(duration)) return this.invalid('Choose a 30 or 60 minute appointment length.')
    return {
      name,
      short_description: input.description.trim() || null,
      service_type: input.type,
      base_price_cents: price,
      currency: 'USD',
      appointment_duration_minutes: input.type === 'appointment' ? duration : null,
      is_published: input.published,
      is_active: input.active,
    }
  }

  private toSession(input: SessionFormInput): NewSession | null {
    const start = new Date(input.startsAt)
    const end = new Date(input.endsAt)
    const capacity = Number(input.capacity)
    const priceOverride = this.parseCents(input.priceOverride, true)
    if (!input.serviceId.trim()) return this.invalid('Choose a service before adding a session.')
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) {
      return this.invalid('Enter a valid start and end time. The end must be later than the start.')
    }
    if (!Number.isInteger(capacity) || capacity < 1) return this.invalid('Session capacity must be a positive whole number.')
    if (priceOverride === undefined) return this.invalid('Enter a valid non-negative session price, or leave it blank to use the service price.')
    if (!validSessionStatuses.has(input.status)) return this.invalid('Choose a valid session status.')
    return {
      service_id: input.serviceId,
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
      location: input.location.trim() || null,
      capacity,
      status: input.status,
      price_override_cents: priceOverride,
    }
  }

  private toWeeklyHours(input: WeeklyHoursFormInput): Omit<WeeklyAvailability, 'id' | 'coach_id'> | null {
    if (!input.dayOfWeek.trim()) return this.invalid('Choose a valid day of the week.')
    const day = Number(input.dayOfWeek)
    if (!Number.isInteger(day) || day < 0 || day > 6) return this.invalid('Choose a valid day of the week.')
    if (!this.isValidTimeRange(input.startTime, input.endTime)) return this.invalid('Enter valid work hours with the end later than the start.')
    if (!this.isValidDate(input.effectiveFrom) || (input.effectiveUntil && !this.isValidDate(input.effectiveUntil))) {
      return this.invalid('Enter valid effective dates for the weekly hours.')
    }
    if (input.effectiveUntil && input.effectiveUntil < input.effectiveFrom) return this.invalid('The effective-until date must be on or after the start date.')
    if (!this.isValidTimeZone(input.timeZone)) return this.invalid('Enter a valid time zone, such as America/Denver.')
    return {
      day_of_week: day,
      start_local_time: input.startTime,
      end_local_time: input.endTime,
      effective_from: input.effectiveFrom,
      effective_until: input.effectiveUntil || null,
      time_zone: input.timeZone.trim(),
      is_active: input.isActive,
    }
  }

  private toOverrides(input: AvailabilityOverrideFormInput): Omit<AvailabilityOverride, 'id' | 'coach_id'>[] | null {
    if (!validOverrideTypes.has(input.type)) return this.invalid('Choose a valid calendar change type.')
    if (!this.isValidDate(input.from) || !this.isValidDate(input.through)) return this.invalid('Choose valid dates for the calendar change.')
    const firstDay = Date.parse(`${input.from}T00:00:00Z`)
    const lastDay = Date.parse(`${input.through}T00:00:00Z`)
    const dayCount = Math.round((lastDay - firstDay) / 86_400_000) + 1
    if (!Number.isFinite(dayCount) || dayCount < 1 || dayCount > 366) return this.invalid('Choose a date range of 1 to 366 days.')
    if (input.type !== 'day_off' && !this.isValidTimeRange(input.startTime, input.endTime)) {
      return this.invalid('Enter valid hours with the end later than the start.')
    }
    return Array.from({ length: dayCount }, (_, index) => ({
      local_date: new Date(firstDay + index * 86_400_000).toISOString().slice(0, 10),
      override_type: input.type,
      start_local_time: input.type === 'day_off' ? null : input.startTime,
      end_local_time: input.type === 'day_off' ? null : input.endTime,
    }))
  }

  private parseCents(value: string, blankIsNull: true): number | null | undefined
  private parseCents(value: string, blankIsNull: false): number | null
  private parseCents(value: string, blankIsNull: boolean): number | null | undefined {
    if (value.trim() === '') return null
    const amount = Number(value)
    const cents = Math.round(amount * 100)
    if (!Number.isFinite(amount) || !Number.isSafeInteger(cents) || amount < 0) return blankIsNull ? undefined : null
    return cents
  }

  private isValidTimeRange(start: string, end: string): boolean {
    const parse = (value: string) => {
      const match = /^(\d{2}):(\d{2})$/.exec(value)
      if (!match) return -1
      const hours = Number(match[1])
      const minutes = Number(match[2])
      return hours < 24 && minutes < 60 ? hours * 60 + minutes : -1
    }
    const startMinutes = parse(start)
    const endMinutes = parse(end)
    return startMinutes >= 0 && endMinutes > startMinutes
  }

  private isValidDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
    const timestamp = Date.parse(`${value}T00:00:00Z`)
    return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value
  }

  private isValidTimeZone(value: string): boolean {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: value.trim() })
      return Boolean(value.trim())
    } catch {
      return false
    }
  }

  private invalid(message: string): null {
    this.view.showError(message)
    return null
  }

  private async run(action: (coachId: string) => Promise<void>, successMessage: string): Promise<boolean> {
    if (!this.selectedCoachId || (!this.access.isCoach && !this.access.isAdmin)) {
      this.view.showError('You do not have permission to manage these records.')
      return false
    }
    const coachId = this.selectedCoachId
    this.view.showBusy(true)
    this.view.showError('')
    const succeeded = await this.doFailureReportingOperation(async () => {
      await action(coachId)
      this.view.showMessage(successMessage)
      await this.load(coachId)
      return true
    }, () => this.view.showBusy(false), 'your changes')
    return succeeded ?? false
  }
}

export type ManagementPresenterFactory = (view: ManagementPageView) => ManagementPresenter

export const defaultManagementPresenterFactory: ManagementPresenterFactory = (view) => new ManagementPresenter(view)

import { supabaseService } from '../model/SupabaseService'
import type {
  AvailabilityOverride,
  CoachProfile,
  ManagerAccess,
  ManagerDashboardData,
  ServiceListing,
  Session,
  WeeklyAvailability,
} from '../model/types'

export interface ManagementPageView {
  showAccess(access: ManagerAccess): void
  showCoachOptions(coaches: CoachProfile[]): void
  showSelectedCoach(coachId: string): void
  showDashboard(data: ManagerDashboardData): void
  showBusy(busy: boolean): void
  showMessage(message: string): void
  showError(message: string): void
}

type NewService = Omit<ServiceListing, 'id' | 'coach_id' | 'sessions'> & { is_published: boolean; is_active: boolean }
type NewSession = Omit<Session, 'id' | 'status'> & { status?: Session['status']; price_override_cents?: number | null }

export class ManagementPresenter {
  private readonly view: ManagementPageView
  private access: ManagerAccess = { userId: null, coachId: null, isCoach: false, isAdmin: false }
  private selectedCoachId: string | null = null

  constructor(view: ManagementPageView) {
    this.view = view
  }

  initialize(): () => void {
    const unsubscribe = supabaseService.onAuthStateChange(() => {
      queueMicrotask(() => { void this.load() })
    })
    void this.load()
    return unsubscribe
  }

  async load(preferredCoachId?: string): Promise<void> {
    this.view.showBusy(true)
    try {
      this.access = await supabaseService.getManagerAccess()
      this.view.showAccess(this.access)
      if (!this.access.isCoach && !this.access.isAdmin) {
        this.selectedCoachId = null
        this.view.showSelectedCoach('')
        this.view.showDashboard({ services: [], sessions: [], weeklyAvailability: [], overrides: [] })
        return
      }

      let options: CoachProfile[] = []
      if (this.access.isAdmin) {
        options = await supabaseService.getManagerCoachOptions()
        this.view.showCoachOptions(options)
      }
      const validSelection = preferredCoachId
        ?? (this.access.isCoach ? this.access.coachId : this.selectedCoachId)
      const selected = options.find((coach) => coach.profile_id === validSelection)?.profile_id
        ?? (this.access.isCoach ? this.access.coachId : options[0]?.profile_id)
      this.selectedCoachId = selected ?? null
      this.view.showSelectedCoach(this.selectedCoachId ?? '')
      if (this.selectedCoachId) this.view.showDashboard(await supabaseService.getManagerDashboard(this.selectedCoachId))
      else this.view.showDashboard({ services: [], sessions: [], weeklyAvailability: [], overrides: [] })
    } catch (error) {
      this.view.showError(this.messageFor(error, 'Could not load Coach Studio.'))
    } finally {
      this.view.showBusy(false)
    }
  }

  async selectCoach(coachId: string): Promise<void> {
    if (!this.access.isAdmin || !coachId) return
    this.selectedCoachId = coachId
    await this.load(coachId)
  }

  async createService(service: NewService): Promise<void> {
    await this.run(async (coachId) => supabaseService.createManagedService(coachId, service), 'Service created.')
  }

  async updateService(id: string, service: Partial<ServiceListing>): Promise<void> {
    await this.run(async () => supabaseService.updateManagedService(id, service), 'Service updated.')
  }

  async createSession(session: NewSession): Promise<void> {
    await this.run(async () => supabaseService.createManagedSession(session), 'Session added to the calendar.')
  }

  async updateSession(id: string, session: Partial<Session> & { price_override_cents?: number | null }): Promise<void> {
    await this.run(async () => supabaseService.updateManagedSession(id, session), 'Session updated.')
  }

  async createWeeklyAvailability(hours: Omit<WeeklyAvailability, 'id'>): Promise<void> {
    await this.run(async (coachId) => supabaseService.createWeeklyAvailability({ ...hours, coach_id: coachId }), 'Weekly hours added.')
  }

  async updateWeeklyAvailability(id: string, hours: Partial<WeeklyAvailability>): Promise<void> {
    await this.run(async () => supabaseService.updateWeeklyAvailability(id, hours), 'Weekly hours updated.')
  }

  async deleteWeeklyAvailability(id: string): Promise<void> {
    await this.run(async () => supabaseService.deleteWeeklyAvailability(id), 'Weekly hours removed.')
  }

  async createOverrides(overrides: Omit<AvailabilityOverride, 'id'>[]): Promise<void> {
    await this.run(async (coachId) => supabaseService.createAvailabilityOverrides(overrides.map((override) => ({ ...override, coach_id: coachId }))), 'Calendar changes saved.')
  }

  async deleteOverride(id: string): Promise<void> {
    await this.run(async () => supabaseService.deleteAvailabilityOverride(id), 'Calendar change removed.')
  }

  private async run(action: (coachId: string) => Promise<void>, successMessage: string): Promise<void> {
    if (!this.selectedCoachId || (!this.access.isCoach && !this.access.isAdmin)) {
      this.view.showError('You do not have permission to manage these records.')
      return
    }
    this.view.showBusy(true)
    this.view.showError('')
    try {
      await action(this.selectedCoachId)
      this.view.showMessage(successMessage)
      await this.load(this.selectedCoachId)
    } catch (error) {
      this.view.showError(this.messageFor(error, 'Could not save your changes.'))
    } finally {
      this.view.showBusy(false)
    }
  }

  private messageFor(error: unknown, fallback: string): string {
    return error instanceof Error ? error.message : fallback
  }
}

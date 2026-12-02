import type { AuthSession, Booking, CoachProfile, PodcastEpisode, ServiceListing } from './types'
import { getDemoServices } from './DemoCatalog'
import publicConfig from '../../config.public.json'

const SESSION_STORAGE_KEY = 'living-dawn-session'

export class SupabaseService {
  private readonly url = publicConfig.SUPABASE_URL?.replace(/\/$/, '')
  private readonly anonKey = publicConfig.SUPABASE_PUBLISHABLE_KEY

  isConfigured(): boolean {
    return Boolean(this.url && this.anonKey)
  }

  private get savedSession(): AuthSession | null {
    try {
      const value = localStorage.getItem(SESSION_STORAGE_KEY)
      return value ? JSON.parse(value) as AuthSession : null
    } catch {
      return null
    }
  }

  get currentUserEmail(): string | null {
    return this.savedSession?.user.email ?? null
  }

  private async request<T>(path: string, options: RequestInit = {}): Promise<T> {
    if (!this.url || !this.anonKey) throw new Error('Add SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY to config.public.json.')
    const session = this.savedSession
    const response = await fetch(`${this.url}${path}`, {
      ...options,
      headers: {
        apikey: this.anonKey,
        Authorization: `Bearer ${session?.access_token ?? this.anonKey}`,
        'Content-Type': 'application/json',
        ...(options.headers ?? {}),
      },
    })
    if (!response.ok) {
      const details = await response.json().catch(() => null) as { message?: string; msg?: string } | null
      throw new Error(details?.message ?? details?.msg ?? `Supabase request failed (${response.status}).`)
    }
    if (response.status === 204) return undefined as T
    return response.json() as Promise<T>
  }

  async getServices(): Promise<ServiceListing[]> {
    if (!this.isConfigured()) return getDemoServices()
    const [services, sessions] = await Promise.all([
      this.request<Omit<ServiceListing, 'sessions'>[]>(
        '/rest/v1/services?select=id,coach_id,name,short_description,service_type,base_price_cents,currency,appointment_duration_minutes&is_published=eq.true&is_active=eq.true&order=name.asc',
      ),
      this.request<ServiceListing['sessions']>(
        `/rest/v1/sessions?select=id,service_id,starts_at,ends_at,location,capacity,status&status=eq.open&starts_at=gte.${encodeURIComponent(new Date().toISOString())}&order=starts_at.asc`,
      ),
    ])
    const sessionMap = new Map<string, ServiceListing['sessions']>()
    sessions.forEach((session) => sessionMap.set(session.service_id, [...(sessionMap.get(session.service_id) ?? []), session]))
    return services.map((service) => ({ ...service, sessions: sessionMap.get(service.id) ?? [] }))
  }

  async signIn(email: string, password: string): Promise<void> {
    const session = await this.request<AuthSession>('/auth/v1/token?grant_type=password', {
      method: 'POST', body: JSON.stringify({ email, password }),
    })
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session))
  }

  async signUp(name: string, email: string, password: string): Promise<boolean> {
    const session = await this.request<AuthSession & { session?: AuthSession | null }>('/auth/v1/signup', {
      method: 'POST', body: JSON.stringify({ email, password, data: { full_name: name } }),
    })
    const authSession = session.access_token ? session : session.session
    if (authSession) localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(authSession))
    return Boolean(authSession)
  }

  signOut(): void {
    localStorage.removeItem(SESSION_STORAGE_KEY)
  }

  async getMyBookings(): Promise<Booking[]> {
    if (!this.savedSession) return []
    return this.request<Booking[]>(
      '/rest/v1/bookings?select=id,status,subtotal_cents,total_cents,currency,created_at,session:sessions(id,starts_at,ends_at,service:services(name))&order=created_at.desc',
    )
  }

  async getPublishedPodcasts(): Promise<PodcastEpisode[]> {
    if (!this.isConfigured()) return []
    const now = encodeURIComponent(new Date().toISOString())
    return this.request<PodcastEpisode[]>(
      `/rest/v1/podcast_episodes?select=id,title,description,audio_url,published_at,duration_seconds&published_at=not.is.null&published_at=lte.${now}&order=published_at.desc`,
    )
  }

  async getActiveCoaches(): Promise<CoachProfile[]> {
    if (!this.isConfigured()) return []
    return this.request<CoachProfile[]>(
      '/rest/v1/public_coaches?select=profile_id,full_name,bio,credentials,specialties&order=full_name.asc',
    )
  }

  async reserveSession(sessionId: string, extraAttendees = 0, method: 'stripe_card' | 'venmo' | 'cash' = 'stripe_card'): Promise<void> {
    if (!this.savedSession) throw new Error('Sign in or create an account before booking a session.')
    await this.request('/rest/v1/rpc/reserve_booking', {
      method: 'POST', body: JSON.stringify({ requested_session_id: sessionId, requested_extra_attendees: extraAttendees, requested_method: method }),
    })
  }
}

export const supabaseService = new SupabaseService()

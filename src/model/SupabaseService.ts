import { createClient } from '@supabase/supabase-js'
import publicConfig from '../../config.public.json'
import { getDemoServices } from './DemoCatalog'
import type { Booking, CoachProfile, PodcastEpisode, ServiceListing } from './types'

const supabaseUrl = publicConfig.SUPABASE_URL.replace(/\/$/, '')
const publishableKey = publicConfig.SUPABASE_PUBLISHABLE_KEY

const supabase = createClient(supabaseUrl, publishableKey, {
  auth: {
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce',
    persistSession: true,
  },
})

export class SupabaseService {
  isConfigured(): boolean {
    return Boolean(supabaseUrl && publishableKey)
  }

  async getCurrentUserEmail(): Promise<string | null> {
    const { data, error } = await supabase.auth.getSession()
    if (error) throw error
    return data.session?.user.email ?? null
  }

  onAuthStateChange(callback: (event: string, email: string | null) => void): () => void {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      callback(event, session?.user.email ?? null)
    })
    return () => subscription.unsubscribe()
  }

  async getServices(): Promise<ServiceListing[]> {
    if (!this.isConfigured()) return getDemoServices()
    const [servicesResult, sessionsResult] = await Promise.all([
      supabase.from('services')
        .select('id,coach_id,name,short_description,service_type,base_price_cents,currency,appointment_duration_minutes')
        .eq('is_published', true).eq('is_active', true).order('name'),
      supabase.from('sessions')
        .select('id,service_id,starts_at,ends_at,location,capacity,status')
        .eq('status', 'open').gte('starts_at', new Date().toISOString()).order('starts_at'),
    ])
    if (servicesResult.error) throw servicesResult.error
    if (sessionsResult.error) throw sessionsResult.error
    const services = servicesResult.data as Omit<ServiceListing, 'sessions'>[]
    const sessions = sessionsResult.data as ServiceListing['sessions']
    const sessionMap = new Map<string, ServiceListing['sessions']>()
    sessions.forEach((session) => sessionMap.set(session.service_id, [...(sessionMap.get(session.service_id) ?? []), session]))
    return services.map((service) => ({ ...service, sessions: sessionMap.get(service.id) ?? [] }))
  }

  async signUp(name: string, email: string, password: string): Promise<boolean> {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: name },
        emailRedirectTo: window.location.origin,
      },
    })
    if (error) throw error
    return Boolean(data.session)
  }

  async signIn(email: string, password: string): Promise<void> {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
  }

  async signInWithGoogle(): Promise<void> {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    })
    if (error) throw error
  }

  async sendMagicLink(email: string): Promise<void> {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: window.location.origin,
        shouldCreateUser: false,
      },
    })
    if (error) throw error
  }

  async sendPasswordReset(email: string): Promise<void> {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin,
    })
    if (error) throw error
  }

  async updatePassword(password: string): Promise<void> {
    const { error } = await supabase.auth.updateUser({ password })
    if (error) throw error
  }

  async signOut(): Promise<void> {
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    if (error) throw error
  }

  async getMyBookings(): Promise<Booking[]> {
    const { data, error } = await supabase.from('bookings')
      .select('id,status,subtotal_cents,total_cents,currency,created_at,session:sessions(id,starts_at,ends_at,service:services(name))')
      .order('created_at', { ascending: false })
    if (error) throw error
    return data as unknown as Booking[]
  }

  async getPublishedPodcasts(): Promise<PodcastEpisode[]> {
    if (!this.isConfigured()) return []
    const { data, error } = await supabase.from('podcast_episodes')
      .select('id,title,description,audio_url,published_at,duration_seconds')
      .not('published_at', 'is', null).lte('published_at', new Date().toISOString())
      .order('published_at', { ascending: false })
    if (error) throw error
    return data as PodcastEpisode[]
  }

  async getActiveCoaches(): Promise<CoachProfile[]> {
    if (!this.isConfigured()) return []
    const { data, error } = await supabase.from('public_coaches')
      .select('profile_id,full_name,bio,credentials,specialties').order('full_name')
    if (error) throw error
    return data as CoachProfile[]
  }

  async reserveSession(sessionId: string, extraAttendees = 0, method: 'stripe_card' | 'venmo' | 'cash' = 'cash'): Promise<void> {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) throw new Error('Sign in or create an account before booking a session.')
    const { error } = await supabase.rpc('reserve_booking', {
      requested_session_id: sessionId,
      requested_extra_attendees: extraAttendees,
      requested_method: method,
    })
    if (error) throw error
  }
}

export const supabaseService = new SupabaseService()

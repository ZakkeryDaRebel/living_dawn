import { createClient, FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js'
import publicConfig from '../../config.public.json'
import { getDemoServices } from './DemoCatalog'
import { Service } from './Service'
import type { ServiceFactory } from './ServiceFactory'
import type {
  AvailabilityOverride,
  AdminCoachProfile,
  AdminDashboardData,
  AdminDashboardMetrics,
  AdminMonthlyRevenue,
  AdminPendingPayment,
  AdminUserRole,
  AdminBlogPost,
  BlogPost,
  BlogPostInput,
  BlogPostPreview,
  AccountProfile,
  AppointmentSlot,
  Booking,
  CoachProfile,
  ManagerAccess,
  ManagerDashboardData,
  ManagedSessionBooking,
  PodcastEpisode,
  SiteContentBlock,
  SiteContentPage,
  LivingDawnRagAnswer,
  ServiceListing,
  Session,
  WeeklyAvailability,
  CoachServiceDisposition,
} from './types'

// Vercel injects these public values at build time. Preview deployments can
// therefore point at the development Supabase project while Production keeps
// using its own values. The JSON config remains the local/default fallback.
const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? publicConfig.SUPABASE_URL).replace(/\/$/, '')
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? publicConfig.SUPABASE_PUBLISHABLE_KEY

async function retryTransientRead(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
  if (method.toUpperCase() !== 'GET') return fetch(input, init)
  const sourceSignal = init?.signal ?? (input instanceof Request ? input.signal : undefined)

  for (let attempt = 0; ; attempt += 1) {
    try {
      const requestInput = input instanceof Request ? input.clone() : input
      const signal = sourceSignal
        ? AbortSignal.any([sourceSignal, AbortSignal.timeout(12_000)])
        : AbortSignal.timeout(12_000)
      const response = await fetch(requestInput, { ...init, signal })
      if (![502, 503, 504].includes(response.status) || attempt >= 2) return response
      await response.body?.cancel()
    } catch (error) {
      if (sourceSignal?.aborted || attempt >= 2) throw error
    }
    await new Promise((resolve) => setTimeout(resolve, (150 * 2 ** attempt) + Math.random() * 100))
  }
}

const defaultClient = createClient(supabaseUrl, publishableKey, {
  global: { fetch: retryTransientRead },
  auth: {
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce',
    persistSession: true,
  },
})

const publicReadCache = new Map<string, { token: object; expiresAt: number; value: Promise<unknown> }>()

function cachedPublicRead<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const cached = publicReadCache.get(key)
  if (cached && cached.expiresAt > Date.now()) return cached.value.then((value) => structuredClone(value) as T)
  const token = {}
  const value = load().catch((error: unknown) => {
    if (publicReadCache.get(key)?.token === token) publicReadCache.delete(key)
    throw error
  })
  publicReadCache.set(key, { token, expiresAt: Date.now() + ttlMs, value })
  return value.then((result) => structuredClone(result))
}

function invalidatePublicRead(key: string): void {
  publicReadCache.delete(key)
}

function invalidatePublicReadsMatching(prefix: string): void {
  for (const key of publicReadCache.keys()) {
    if (key.startsWith(prefix)) publicReadCache.delete(key)
  }
}

function groupByServiceId<T extends { service_id: string }>(items: T[]): Map<string, T[]> {
  const grouped = new Map<string, T[]>()
  items.forEach((item) => grouped.set(item.service_id, [...(grouped.get(item.service_id) ?? []), item]))
  return grouped
}

const serviceImageBucket = 'service-images'

function mapServiceRow(row: Record<string, unknown>, client: SupabaseClient): Omit<ServiceListing, 'sessions'> {
  const paths = Array.isArray(row.service_image_paths) ? row.service_image_paths as string[] : []
  return {
    id: String(row.id),
    coach_id: String(row.coach_id),
    name: String(row.name),
    short_description: row.short_description as string | null,
    service_type: row.service_type as ServiceListing['service_type'],
    category: row.category as ServiceListing['category'],
    base_price_cents: Number(row.base_price_cents),
    currency: String(row.currency),
    duration_minutes: Number(row.duration_minutes),
    photos: paths.map((path) => ({ path, url: client.storage.from(serviceImageBucket).getPublicUrl(path).data.publicUrl })),
    is_published: row.is_published as boolean | undefined,
    is_active: row.is_active as boolean | undefined,
  }
}

export class SupabaseService extends Service {
  private readonly supabase: SupabaseClient

  constructor(client: SupabaseClient = defaultClient) {
    super()
    this.supabase = client
  }

  isConfigured(): boolean {
    return Boolean(supabaseUrl && publishableKey)
  }

  async getCurrentUserEmail(): Promise<string | null> {
    const { data, error } = await this.supabase.auth.getSession()
    if (error) throw error
    return data.session?.user.email ?? null
  }

  onAuthStateChange(callback: (event: string, email: string | null) => void): () => void {
    const { data: { subscription } } = this.supabase.auth.onAuthStateChange((event, session) => {
      callback(event, session?.user.email ?? null)
    })
    return () => subscription.unsubscribe()
  }

  async getServices(): Promise<ServiceListing[]> {
    if (!this.isConfigured()) return getDemoServices()
    if (this.supabase === defaultClient) return cachedPublicRead('public-services', 15_000, () => this.loadPublicServices())
    return this.loadPublicServices()
  }

  private async loadPublicServices(): Promise<ServiceListing[]> {
    const [servicesResult, sessionsResult, availabilityResult, coaches] = await Promise.all([
      this.supabase.from('services')
        .select('id,coach_id,name,short_description,service_type,category,base_price_cents,currency,duration_minutes,service_image_paths')
        .eq('is_published', true).eq('is_active', true).order('name'),
      this.supabase.from('sessions')
        .select('id,service_id,starts_at,ends_at,location,capacity,status')
        .eq('status', 'open').gte('starts_at', new Date().toISOString()).order('starts_at'),
      this.supabase.rpc('get_public_session_availability'),
      this.getActiveCoaches(),
    ])
    if (servicesResult.error) throw servicesResult.error
    if (sessionsResult.error) throw sessionsResult.error
    if (availabilityResult.error) throw availabilityResult.error
    const services = (servicesResult.data as Record<string, unknown>[]).map((row) => mapServiceRow(row, this.supabase))
    const seatsBySession = new Map(
      (availabilityResult.data as { session_id: string; reserved_seats: number }[]).map(({ session_id, reserved_seats }) => [session_id, reserved_seats]),
    )
    const sessions = (sessionsResult.data as Omit<Session, 'reserved_seats'>[]).map((session) => ({
      ...session,
      reserved_seats: seatsBySession.get(session.id) ?? 0,
    }))
    const sessionsByService = groupByServiceId(sessions)
    const coachNames = new Map(coaches.map((coach) => [coach.profile_id, coach.full_name]))
    return services.map((service) => ({
      ...service,
      coach_name: coachNames.get(service.coach_id),
      sessions: sessionsByService.get(service.id) ?? [],
    }))
  }

  onSessionAvailabilityChange(callback: () => void): () => void {
    const channel = this.supabase.channel('public-session-availability')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'sessions',
      }, () => {
        invalidatePublicRead('public-services')
        invalidatePublicReadsMatching('appointment-availability:')
        callback()
      })
      .subscribe()
    return () => { void this.supabase.removeChannel(channel) }
  }

  async getPublicAppointmentAvailability(serviceId: string, fromDate: string, throughDate: string): Promise<AppointmentSlot[]> {
    const key = `appointment-availability:${serviceId}:${fromDate}:${throughDate}`
    if (this.supabase === defaultClient) return cachedPublicRead(key, 10_000, () => this.loadPublicAppointmentAvailability(serviceId, fromDate, throughDate))
    return this.loadPublicAppointmentAvailability(serviceId, fromDate, throughDate)
  }

  private async loadPublicAppointmentAvailability(serviceId: string, fromDate: string, throughDate: string): Promise<AppointmentSlot[]> {
    const { data, error } = await this.supabase.rpc('get_public_appointment_availability', {
      requested_service_id: serviceId,
      requested_start_date: fromDate,
      requested_end_date: throughDate,
    })
    if (error) throw error
    return data as AppointmentSlot[]
  }

  async signUp(name: string, email: string, password: string): Promise<boolean> {
    const { data, error } = await this.supabase.auth.signUp({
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
    const { error } = await this.supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
  }

  async signInWithGoogle(): Promise<void> {
    const { error } = await this.supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    })
    if (error) throw error
  }

  async sendMagicLink(email: string): Promise<void> {
    const { error } = await this.supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: window.location.origin,
        shouldCreateUser: false,
      },
    })
    if (error) throw error
  }

  async sendPasswordReset(email: string): Promise<void> {
    const { error } = await this.supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin,
    })
    if (error) throw error
  }

  async updatePassword(password: string): Promise<void> {
    const { error } = await this.supabase.auth.updateUser({ password })
    if (error) throw error
  }

  async signOut(): Promise<void> {
    const { error } = await this.supabase.auth.signOut({ scope: 'local' })
    if (error) throw error
  }

  async getMyBookings(): Promise<Booking[]> {
    const { data, error } = await this.supabase.from('bookings')
      .select('id,status,subtotal_cents,total_cents,currency,created_at,hold_expires_at,session:sessions(id,starts_at,ends_at,service:services(name))')
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false })
    if (error) throw error
    return data as unknown as Booking[]
  }

  async getMyAccountProfile(): Promise<AccountProfile | null> {
    const { data: { user }, error: authError } = await this.supabase.auth.getUser()
    if (authError) throw authError
    if (!user) return null

    const [profileResult, coachResult] = await Promise.all([
      this.supabase.from('profiles')
        .select('full_name,phone,booking_notifications_enabled,email_list_enabled')
        .eq('id', user.id).maybeSingle(),
      this.supabase.from('coaches')
        .select('profile_image_url').eq('profile_id', user.id).maybeSingle(),
    ])
    if (profileResult.error) throw profileResult.error
    if (coachResult.error) throw coachResult.error
    if (!profileResult.data) return null
    return {
      user_id: user.id,
      full_name: String(profileResult.data.full_name ?? ''),
      phone: profileResult.data.phone as string | null,
      booking_notifications_enabled: Boolean(profileResult.data.booking_notifications_enabled),
      email_list_enabled: Boolean(profileResult.data.email_list_enabled),
      is_coach: Boolean(coachResult.data),
      profile_image_url: coachResult.data?.profile_image_url as string | null ?? null,
    }
  }

  async updateMyAccountSettings(settings: {
    full_name: string
    phone: string | null
    booking_notifications_enabled: boolean
    email_list_enabled: boolean
  }): Promise<void> {
    const { error } = await this.supabase.rpc('update_my_account_settings', {
      requested_full_name: settings.full_name,
      requested_phone: settings.phone,
      requested_booking_notifications_enabled: settings.booking_notifications_enabled,
      requested_email_list_enabled: settings.email_list_enabled,
    })
    if (error) throw error
  }

  async uploadMyCoachProfilePhoto(file: File): Promise<void> {
    const { data: { user }, error: authError } = await this.supabase.auth.getUser()
    if (authError) throw authError
    if (!user) throw new Error('Sign in to change your coach profile photo.')
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choose a JPEG, PNG, or WebP profile photo.')
    if (file.size > 10 * 1024 * 1024) throw new Error('The profile photo must be 10 MB or smaller.')

    const currentProfile = await this.getMyAccountProfile()
    if (!currentProfile?.is_coach) throw new Error('Only coaches can change a coach profile photo.')
    const extension = file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/png' ? 'png' : 'webp'
    const path = `${user.id}/${crypto.randomUUID()}.${extension}`
    const bucket = this.supabase.storage.from('coach-portraits')
    const { error: uploadError } = await bucket.upload(path, file, { contentType: file.type, upsert: false })
    if (uploadError) throw uploadError

    const publicUrl = bucket.getPublicUrl(path).data.publicUrl
    const { error: updateError } = await this.supabase.rpc('update_my_coach_profile_photo', { requested_photo_url: publicUrl })
    if (updateError) {
      await bucket.remove([path])
      throw updateError
    }
    await this.removeStoredCoachPhoto(currentProfile.profile_image_url, user.id)
  }

  async removeMyCoachProfilePhoto(): Promise<void> {
    const { data: { user }, error: authError } = await this.supabase.auth.getUser()
    if (authError) throw authError
    if (!user) throw new Error('Sign in to change your coach profile photo.')
    const currentProfile = await this.getMyAccountProfile()
    if (!currentProfile?.is_coach) throw new Error('Only coaches can change a coach profile photo.')
    const { error } = await this.supabase.rpc('update_my_coach_profile_photo', { requested_photo_url: null })
    if (error) throw error
    await this.removeStoredCoachPhoto(currentProfile.profile_image_url, user.id)
  }

  private async removeStoredCoachPhoto(photoUrl: string | null, userId: string): Promise<void> {
    if (!photoUrl) return
    try {
      const pathname = new URL(photoUrl).pathname
      const bucketPrefix = '/storage/v1/object/public/coach-portraits/'
      if (!pathname.startsWith(bucketPrefix)) return
      const path = decodeURIComponent(pathname.slice(bucketPrefix.length))
      if (path.split('/')[0] !== userId) return
      await this.supabase.storage.from('coach-portraits').remove([path])
    } catch {
      // A stale or externally hosted portrait should not undo the saved profile change.
    }
  }

  async cancelMyBooking(bookingId: string): Promise<void> {
    const { error } = await this.supabase.rpc('cancel_my_booking', { requested_booking_id: bookingId })
    if (error) throw error
  }

  async deleteMyAccount(confirmation: string): Promise<void> {
    const { error } = await this.supabase.functions.invoke('delete-account', { body: { confirmation } })
    if (error instanceof FunctionsHttpError) {
      const response = await error.context.json().catch(() => null) as { error?: string } | null
      throw new Error(response?.error ?? 'Account deletion could not be completed.')
    }
    if (error) throw error
    // The Edge Function has deleted the user; clear the local PKCE session too.
    await this.supabase.auth.signOut({ scope: 'local' })
  }

  async getPublishedPodcasts(): Promise<PodcastEpisode[]> {
    if (!this.isConfigured()) return []
    if (this.supabase === defaultClient) return cachedPublicRead('published-podcasts', 60_000, () => this.loadPublishedPodcasts())
    return this.loadPublishedPodcasts()
  }

  private async loadPublishedPodcasts(): Promise<PodcastEpisode[]> {
    const { data, error } = await this.supabase.from('podcast_episodes')
      .select('id,title,description,audio_url,published_at,duration_seconds')
      .not('published_at', 'is', null).lte('published_at', new Date().toISOString())
      .order('published_at', { ascending: false })
    if (error) throw error
    return data as PodcastEpisode[]
  }

  async getPublishedSiteContent(pageKey: SiteContentPage): Promise<SiteContentBlock[]> {
    if (!this.isConfigured()) return []
    if (this.supabase === defaultClient) return cachedPublicRead(`published-site-content:${pageKey}`, 60_000, () => this.loadPublishedSiteContent(pageKey))
    return this.loadPublishedSiteContent(pageKey)
  }

  private async loadPublishedSiteContent(pageKey: SiteContentPage): Promise<SiteContentBlock[]> {
    const { data, error } = await this.supabase.from('site_content')
      .select('id,page_key,content_key,section_key,eyebrow,accent_text,title,body,sort_order')
      .eq('page_key', pageKey).eq('is_published', true).order('sort_order')
    if (error) throw error
    return data as SiteContentBlock[]
  }

  async askLivingDawn(question: string): Promise<LivingDawnRagAnswer> {
    const { data, error } = await this.supabase.functions.invoke('ask-living-dawn', { body: { question } })
    if (error instanceof FunctionsHttpError) {
      const response = await error.context.json().catch(() => null) as { error?: string } | null
      throw new Error(response?.error ?? 'Living Dawn could not answer right now.')
    }
    if (error) throw error
    if (!data || typeof data.answer !== 'string' || !Array.isArray(data.sources) || typeof data.fallback !== 'boolean') {
      throw new Error('Living Dawn returned an unexpected answer. Please try again.')
    }
    return data as LivingDawnRagAnswer
  }

  async getActiveCoaches(): Promise<CoachProfile[]> {
    if (!this.isConfigured()) return []
    if (this.supabase === defaultClient) return cachedPublicRead('active-coaches', 60_000, () => this.loadActiveCoaches())
    return this.loadActiveCoaches()
  }

  private async loadActiveCoaches(): Promise<CoachProfile[]> {
    const { data, error } = await this.supabase.from('public_coaches')
      .select('profile_id,full_name,bio,credentials,specialties,profile_image_url').order('full_name')
    if (error) throw error
    return data as CoachProfile[]
  }

  async getManagerAccess(): Promise<ManagerAccess> {
    const { data: { session } } = await this.supabase.auth.getSession()
    const user = session?.user
    if (!user) return { userId: null, coachId: null, isCoach: false, isAdmin: false }

    const [coachResult, adminResult] = await Promise.all([
      this.supabase.from('coaches').select('profile_id,is_active').eq('profile_id', user.id).maybeSingle(),
      this.supabase.from('admin_users').select('profile_id').eq('profile_id', user.id).maybeSingle(),
    ])
    if (coachResult.error) throw coachResult.error
    if (adminResult.error) throw adminResult.error
    return {
      userId: user.id,
      coachId: coachResult.data?.profile_id ?? null,
      isCoach: Boolean(coachResult.data?.is_active),
      isAdmin: Boolean(adminResult.data),
    }
  }

  async getAdminDashboardData(): Promise<AdminDashboardData> {
    const [metricsResult, revenueResult, paymentsResult, usersResult] = await Promise.all([
      this.supabase.rpc('get_admin_dashboard_metrics'),
      this.supabase.rpc('get_admin_monthly_revenue'),
      this.supabase.rpc('get_admin_pending_payments'),
      this.supabase.rpc('get_admin_user_roles'),
    ])
    for (const result of [metricsResult, revenueResult, paymentsResult, usersResult]) {
      if (result.error) throw result.error
    }
    return {
      metrics: (metricsResult.data?.[0] ?? {
        registered_customers: 0,
        registrations_7d: 0,
        deletions_7d: 0,
        registrations_month: 0,
        deletions_month: 0,
      }) as AdminDashboardMetrics,
      monthlyRevenue: (revenueResult.data ?? []) as AdminMonthlyRevenue[],
      pendingPayments: (paymentsResult.data ?? []) as AdminPendingPayment[],
      users: (usersResult.data ?? []) as AdminUserRole[],
    }
  }

  async getAdminCoachProfile(userId: string): Promise<AdminCoachProfile | null> {
    const { data, error } = await this.supabase.rpc('get_admin_coach_profile', { requested_user_id: userId })
    if (error) throw error
    return (data?.[0] as AdminCoachProfile | undefined) ?? null
  }

  async setAdminCoachRole(
    userId: string,
    active: boolean,
    serviceAction: CoachServiceDisposition = 'keep',
    transferTo: string | null = null,
  ): Promise<{ deleted_services: number; preserved_services: number }> {
    const { data, error } = await this.supabase.rpc('admin_set_coach_role', {
      requested_user_id: userId,
      requested_active: active,
      requested_service_action: serviceAction,
      requested_transfer_to: transferTo,
    })
    if (error) throw error
    invalidatePublicRead('active-coaches')
    invalidatePublicRead('public-services')
    return (data?.[0] as { deleted_services: number; preserved_services: number } | undefined)
      ?? { deleted_services: 0, preserved_services: 0 }
  }

  async updateAdminCoachProfile(profile: Omit<AdminCoachProfile, 'is_active' | 'user_id'> & { user_id: string }): Promise<void> {
    const { error } = await this.supabase.rpc('admin_update_coach_profile', {
      requested_user_id: profile.user_id,
      requested_full_name: profile.full_name,
      requested_bio: profile.bio,
      requested_credentials: profile.credentials,
      requested_specialties: profile.specialties,
      requested_profile_image_url: profile.profile_image_url,
    })
    if (error) throw error
    invalidatePublicRead('active-coaches')
    invalidatePublicRead('public-services')
  }

  async getAdminBlogPosts(): Promise<AdminBlogPost[]> {
    const { data, error } = await this.supabase.from('blog_posts')
      .select('id,slug,title,excerpt,body_markdown,cover_image_url,status,published_at,embedding_status,created_at,updated_at')
      .order('updated_at', { ascending: false })
    if (error) throw error
    return data as AdminBlogPost[]
  }

  async saveAdminBlogPost(input: BlogPostInput): Promise<{ id: string; embeddingError: string | null }> {
    const { data: id, error } = await this.supabase.rpc('admin_save_blog_post', {
      requested_post_id: input.id,
      requested_title: input.title,
      requested_slug: input.slug,
      requested_excerpt: input.excerpt,
      requested_body_markdown: input.body_markdown,
      requested_cover_image_url: input.cover_image_url,
      requested_status: input.status,
    })
    if (error) throw error
    invalidatePublicRead('published-blog-posts')
    invalidatePublicReadsMatching('published-blog-post:')
    return { id: String(id), embeddingError: await this.generateAdminBlogEmbeddings(String(id)) }
  }

  async generateAdminBlogEmbeddings(postId: string): Promise<string | null> {
    const { error } = await this.supabase.functions.invoke('embed-blog-post', { body: { post_id: postId } })
    if (!error) return null
    if (error instanceof FunctionsHttpError) {
      const response = await error.context.json().catch(() => null) as { error?: string } | null
      return response?.error ?? 'The post was saved, but embeddings could not be generated.'
    }
    return error.message || 'The post was saved, but embeddings could not be generated.'
  }

  async getPublishedBlogPosts(): Promise<BlogPostPreview[]> {
    if (this.supabase === defaultClient) return cachedPublicRead('published-blog-posts', 15_000, () => this.loadPublishedBlogPosts())
    return this.loadPublishedBlogPosts()
  }

  private async loadPublishedBlogPosts(): Promise<BlogPostPreview[]> {
    const { data, error } = await this.supabase.from('blog_posts')
      .select('id,slug,title,excerpt,cover_image_url,published_at')
      .eq('status', 'published').lte('published_at', new Date().toISOString())
      .order('published_at', { ascending: false })
    if (error) throw error
    return data as BlogPostPreview[]
  }

  async getPublishedBlogPost(slug: string): Promise<BlogPost | null> {
    if (this.supabase === defaultClient) return cachedPublicRead(`published-blog-post:${slug}`, 15_000, () => this.loadPublishedBlogPost(slug))
    return this.loadPublishedBlogPost(slug)
  }

  private async loadPublishedBlogPost(slug: string): Promise<BlogPost | null> {
    const { data, error } = await this.supabase.from('blog_posts')
      .select('id,slug,title,excerpt,body_markdown,cover_image_url,published_at')
      .eq('slug', slug).eq('status', 'published').lte('published_at', new Date().toISOString()).maybeSingle()
    if (error) throw error
    return data as BlogPost | null
  }

  async getManagerCoachOptions(): Promise<CoachProfile[]> {
    const { data, error } = await this.supabase.rpc('list_managed_coaches')
    if (error) throw error
    return data as CoachProfile[]
  }

  async getManagerDashboard(coachId: string): Promise<ManagerDashboardData> {
    const currentAccess = await this.getManagerAccess()
    const [serviceResult, weeklyResult, overrideResult] = await Promise.all([
      this.supabase.from('services')
      .select('id,coach_id,name,short_description,service_type,category,base_price_cents,currency,duration_minutes,service_image_paths,is_published,is_active')
        .eq('coach_id', coachId).order('name'),
      this.supabase.from('coach_weekly_availability')
        .select('id,coach_id,day_of_week,start_local_time,end_local_time,time_zone,effective_from,effective_until,is_active')
        .eq('coach_id', coachId).order('day_of_week').order('start_local_time'),
      this.supabase.from('coach_availability_overrides')
        .select('id,coach_id,local_date,override_type,start_local_time,end_local_time')
        .eq('coach_id', coachId).order('local_date', { ascending: false }),
    ])
    if (serviceResult.error) throw serviceResult.error
    if (weeklyResult.error) throw weeklyResult.error
    if (overrideResult.error) throw overrideResult.error

    const services = (serviceResult.data as Record<string, unknown>[]).map((row) => mapServiceRow(row, this.supabase))
    const serviceIds = services.map((service) => service.id)
    let sessions: Session[] = []
    if (serviceIds.length) {
      const sessionResult = await this.supabase.from('sessions')
        .select('id,service_id,starts_at,ends_at,location,capacity,status,price_override_cents')
        .in('service_id', serviceIds).order('starts_at')
      if (sessionResult.error) throw sessionResult.error
      sessions = sessionResult.data as Session[]
    }
    const sessionsByService = groupByServiceId(sessions)

    return {
      services: services.map((service) => ({ ...service, sessions: sessionsByService.get(service.id) ?? [] })),
      sessions,
      weeklyAvailability: weeklyResult.data as WeeklyAvailability[],
      overrides: overrideResult.data as AvailabilityOverride[],
      sessionBookings: currentAccess.isAdmin && currentAccess.userId !== coachId
        ? []
        : await this.getManagedSessionBookings(coachId),
    }
  }

  async getManagedSessionBookings(coachId: string): Promise<ManagedSessionBooking[]> {
    const { data, error } = await this.supabase.rpc('get_managed_session_bookings', {
      requested_coach_id: coachId,
    })
    if (error) throw error
    return data as ManagedSessionBooking[]
  }

  async createManagedService(coachId: string, service: Omit<ServiceListing, 'id' | 'coach_id' | 'sessions' | 'photos'> & { is_published: boolean; is_active: boolean }): Promise<string> {
    const { data, error } = await this.supabase.from('services').insert({
      ...service, service_image_paths: [], coach_id: coachId,
    }).select('id').single()
    if (error) throw error
    invalidatePublicRead('public-services')
    return data.id as string
  }

  async updateManagedService(serviceId: string, changes: Partial<Omit<ServiceListing, 'photos' | 'sessions'>>): Promise<void> {
    const { error } = await this.supabase.from('services').update(changes).eq('id', serviceId)
    if (error) throw error
    invalidatePublicRead('public-services')
  }

  async uploadManagedServiceImages(serviceId: string, files: File[]): Promise<void> {
    const { data: row, error: readError } = await this.supabase.from('services')
      .select('service_image_paths').eq('id', serviceId).single()
    if (readError) throw readError
    const existing = (row.service_image_paths as string[] | null) ?? []
    if (existing.length + files.length > 8) throw new Error('A service can have up to 8 photos.')
    const uploaded: string[] = []
    try {
      for (const file of files) {
        const extension = file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/png' ? 'png' : 'webp'
        const path = `${serviceId}/${crypto.randomUUID()}.${extension}`
        const { error } = await this.supabase.storage.from(serviceImageBucket).upload(path, file, { contentType: file.type, upsert: false })
        if (error) throw error
        uploaded.push(path)
      }
      const { error } = await this.supabase.from('services')
        .update({ service_image_paths: [...existing, ...uploaded] }).eq('id', serviceId)
      if (error) throw error
      invalidatePublicRead('public-services')
    } catch (error) {
      if (uploaded.length) await this.supabase.storage.from(serviceImageBucket).remove(uploaded)
      throw error
    }
  }

  async deleteManagedServiceImage(serviceId: string, path: string): Promise<void> {
    const { data: row, error: readError } = await this.supabase.from('services')
      .select('service_image_paths').eq('id', serviceId).single()
    if (readError) throw readError
    const paths = (row.service_image_paths as string[] | null) ?? []
    if (!paths.includes(path)) throw new Error('That photo is not attached to this service.')
    const { error: updateError } = await this.supabase.from('services')
      .update({ service_image_paths: paths.filter((item) => item !== path) }).eq('id', serviceId)
    if (updateError) throw updateError
    invalidatePublicRead('public-services')
    const { error } = await this.supabase.storage.from(serviceImageBucket).remove([path])
    if (error) throw error
  }

  async createManagedSession(session: Omit<Session, 'id' | 'status'> & { status?: Session['status']; price_override_cents?: number | null }): Promise<void> {
    const { error } = await this.supabase.from('sessions').insert(session)
    if (error) throw error
    invalidatePublicRead('public-services')
    invalidatePublicReadsMatching('appointment-availability:')
  }

  async updateManagedSession(sessionId: string, changes: Partial<Session> & { price_override_cents?: number | null }): Promise<void> {
    const { error } = await this.supabase.from('sessions').update(changes).eq('id', sessionId)
    if (error) throw error
    invalidatePublicRead('public-services')
    invalidatePublicReadsMatching('appointment-availability:')
  }

  async createWeeklyAvailability(hours: Omit<WeeklyAvailability, 'id'>): Promise<void> {
    const { error } = await this.supabase.from('coach_weekly_availability').insert(hours)
    if (error) throw error
    invalidatePublicReadsMatching('appointment-availability:')
  }

  async updateWeeklyAvailability(id: string, changes: Partial<WeeklyAvailability>): Promise<void> {
    const { error } = await this.supabase.from('coach_weekly_availability').update(changes).eq('id', id)
    if (error) throw error
    invalidatePublicReadsMatching('appointment-availability:')
  }

  async deleteWeeklyAvailability(id: string): Promise<void> {
    const { error } = await this.supabase.from('coach_weekly_availability').delete().eq('id', id)
    if (error) throw error
    invalidatePublicReadsMatching('appointment-availability:')
  }

  async createAvailabilityOverrides(overrides: Omit<AvailabilityOverride, 'id'>[]): Promise<void> {
    if (!overrides.length) return
    const { error } = await this.supabase.from('coach_availability_overrides').insert(overrides)
    if (error) throw error
    invalidatePublicReadsMatching('appointment-availability:')
  }

  async deleteAvailabilityOverride(id: string): Promise<void> {
    const { error } = await this.supabase.from('coach_availability_overrides').delete().eq('id', id)
    if (error) throw error
    invalidatePublicReadsMatching('appointment-availability:')
  }

  async reserveSession(sessionId: string, extraAttendees = 0, method: 'stripe_card' | 'venmo' | 'cash' = 'cash'): Promise<void> {
    const { data: { session } } = await this.supabase.auth.getSession()
    if (!session) throw new Error('Sign in or create an account before booking a session.')
    const { error } = await this.supabase.rpc('reserve_booking', {
      requested_session_id: sessionId,
      requested_extra_attendees: extraAttendees,
      requested_method: method,
    })
    if (error) throw error
    invalidatePublicRead('public-services')
  }

  async reserveAppointment(serviceId: string, localDate: string, startsAt: string): Promise<void> {
    const { data: { session } } = await this.supabase.auth.getSession()
    if (!session) throw new Error('Sign in or create an account before booking an appointment.')
    const { error } = await this.supabase.rpc('reserve_appointment', {
      requested_service_id: serviceId,
      requested_local_date: localDate,
      requested_starts_at: startsAt,
    })
    if (error) throw error
    invalidatePublicRead('public-services')
    invalidatePublicReadsMatching('appointment-availability:')
  }
}

export function prefetchPublicPageData(page: 'blog' | 'podcasts' | 'offerings' | 'about'): void {
  const service = new SupabaseService()
  let requests: Promise<unknown>[] = []
  switch (page) {
    case 'blog': requests = [service.getPublishedBlogPosts()]; break
    case 'podcasts': requests = [service.getPublishedPodcasts()]; break
    case 'offerings': requests = [service.getServices()]; break
    case 'about': requests = [service.getActiveCoaches(), service.getPublishedSiteContent('about')]; break
  }
  void Promise.all(requests).catch(() => undefined)
}

export class SupabaseServiceFactory implements ServiceFactory<SupabaseService> {
  create(): SupabaseService {
    return new SupabaseService()
  }
}

export const supabaseServiceFactory = new SupabaseServiceFactory()

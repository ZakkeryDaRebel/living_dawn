export type Session = {
  id: string
  service_id: string
  starts_at: string
  ends_at: string
  location: string | null
  capacity: number
  reserved_seats?: number
  price_override_cents?: number | null
  status: 'open' | 'cancelled' | 'completed'
}

export type AppointmentSlot = {
  local_date: string
  starts_at: string
  ends_at: string
  time_zone: string
}

export const serviceCategories = [
  { value: 'yoga_movement', label: 'Yoga & movement' },
  { value: 'health_coaching', label: 'Health coaching' },
  { value: 'workshops', label: 'Workshops & groups' },
  { value: 'nutrition_wellness', label: 'Nutrition & wellness' },
  { value: 'other', label: 'Other' },
] as const

export type ServiceCategory = typeof serviceCategories[number]['value']

export type ServicePhoto = { path: string; url: string }

export type ServiceListing = {
  id: string
  coach_id: string
  coach_name?: string
  name: string
  short_description: string | null
  service_type: 'group_class' | 'appointment'
  category: ServiceCategory
  base_price_cents: number
  currency: string
  duration_minutes: number
  photos: ServicePhoto[]
  is_published?: boolean
  is_active?: boolean
  sessions: Session[]
}

export type Booking = {
  id: string
  status: string
  subtotal_cents: number
  total_cents: number
  currency: string
  created_at: string
  hold_expires_at?: string | null
  session: {
    id: string
    starts_at: string
    ends_at: string
    service: { name: string } | null
  } | null
}

export type AccountProfile = {
  user_id: string
  full_name: string
  phone: string | null
  booking_notifications_enabled: boolean
  email_list_enabled: boolean
  is_coach: boolean
  profile_image_url: string | null
}

export type AuthSession = {
  access_token: string
  refresh_token: string
  expires_at?: number
  user: { id: string; email?: string }
}

export type PodcastEpisode = {
  id: string
  title: string
  description: string | null
  audio_url: string
  published_at: string
  duration_seconds: number | null
}

export type LivingDawnRagSource = {
  title: string
  url: string
  type: 'service' | 'session' | 'blog' | 'podcast' | 'coach' | 'site_page'
}

export type SiteContentPage = 'home' | 'about'

export type SiteContentBlock = {
  id: string
  page_key: SiteContentPage
  content_key: string
  section_key: string
  eyebrow: string | null
  accent_text: string | null
  title: string
  body: string
  sort_order: number
}

export type LivingDawnRagAnswer = {
  answer: string
  sources: LivingDawnRagSource[]
  fallback: boolean
}

export type CoachProfile = {
  profile_id: string
  full_name: string
  bio: string | null
  credentials: string | null
  specialties: string[]
  profile_image_url?: string | null
}

export type WeeklyAvailability = {
  id: string
  coach_id: string
  day_of_week: number
  start_local_time: string
  end_local_time: string
  time_zone: string
  effective_from: string
  effective_until: string | null
  is_active: boolean
}

export type AvailabilityOverride = {
  id: string
  coach_id: string
  local_date: string
  override_type: 'remove_time' | 'add_time' | 'replace_day' | 'day_off'
  start_local_time: string | null
  end_local_time: string | null
}

export type ManagerAccess = {
  userId: string | null
  coachId: string | null
  isCoach: boolean
  isAdmin: boolean
}

export type AdminDashboardMetrics = {
  registered_customers: number
  registrations_7d: number
  deletions_7d: number
  registrations_month: number
  deletions_month: number
}

export type AdminMonthlyRevenue = {
  revenue_month: string
  currency: string
  revenue_cents: number
}

export type AdminPendingPayment = {
  payment_id: string
  status: 'pending' | 'processing'
  method: string
  amount_cents: number
  currency: string
  created_at: string
  service_name: string
  session_starts_at: string
}

export type AdminUserRole = {
  user_id: string
  full_name: string
  role: 'Admin' | 'Coach' | 'Coach (inactive)' | 'Customer'
}

export type AdminCoachProfile = {
  user_id: string
  full_name: string
  bio: string | null
  credentials: string | null
  specialties: string[]
  profile_image_url: string | null
  is_active: boolean
}

export type AdminDashboardData = {
  metrics: AdminDashboardMetrics
  monthlyRevenue: AdminMonthlyRevenue[]
  pendingPayments: AdminPendingPayment[]
  users: AdminUserRole[]
}

export type CoachServiceDisposition = 'keep' | 'transfer' | 'delete'

export type BlogPostPreview = {
  id: string
  slug: string
  title: string
  excerpt: string | null
  cover_image_url: string | null
  published_at: string
}

export type BlogPost = BlogPostPreview & { body_markdown: string }

export type AdminBlogPost = BlogPost & {
  status: 'draft' | 'published'
  embedding_status: 'pending' | 'processing' | 'ready' | 'failed'
  created_at: string
  updated_at: string
}

export type BlogPostInput = {
  id: string | null
  title: string
  slug: string
  excerpt: string
  body_markdown: string
  cover_image_url: string
  status: 'draft' | 'published'
}

export type UserInfo = {
  userId: string | null
  email: string | null
  isCoach: boolean
  isAdmin: boolean
  isLoading: boolean
}

export const emptyUserInfo: UserInfo = {
  userId: null,
  email: null,
  isCoach: false,
  isAdmin: false,
  isLoading: false,
}

export type ManagerDashboardData = {
  services: ServiceListing[]
  sessions: Session[]
  weeklyAvailability: WeeklyAvailability[]
  overrides: AvailabilityOverride[]
  sessionBookings?: ManagedSessionBooking[]
}

export type ManagedSessionBooking = {
  session_id: string
  service_name: string
  starts_at: string
  ends_at: string
  location: string | null
  booking_count: number
  booking_id: string
  customer_name: string
  contact_email: string | null
  contact_phone: string | null
}

export const emptyManagerDashboard: ManagerDashboardData = {
  services: [],
  sessions: [],
  weeklyAvailability: [],
  overrides: [],
}

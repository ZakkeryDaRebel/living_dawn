export type Session = {
  id: string
  service_id: string
  starts_at: string
  ends_at: string
  location: string | null
  capacity: number
  status: 'open' | 'cancelled' | 'completed'
}

export type ServiceListing = {
  id: string
  coach_id: string
  name: string
  short_description: string | null
  service_type: 'group_class' | 'appointment'
  base_price_cents: number
  currency: string
  appointment_duration_minutes: number | null
  sessions: Session[]
}

export type Booking = {
  id: string
  status: string
  subtotal_cents: number
  total_cents: number
  currency: string
  created_at: string
  session: {
    id: string
    starts_at: string
    ends_at: string
    service: { name: string } | null
  } | null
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

export type CoachProfile = {
  profile_id: string
  full_name: string
  bio: string | null
  credentials: string | null
  specialties: string[]
}

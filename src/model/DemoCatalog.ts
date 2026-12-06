import type { ServiceListing } from './types'

const nextDate = (daysAhead: number, hour: number) => {
  const date = new Date()
  date.setDate(date.getDate() + daysAhead)
  date.setHours(hour, 0, 0, 0)
  return date
}

const demoServices: ServiceListing[] = [
  {
    id: 'demo-yoga', coach_id: 'demo-coach', coach_name: 'Living Dawn Coach', name: 'Slow Flow Yoga',
    short_description: 'A grounding, all-levels class to make space in your body and your day.',
    service_type: 'group_class', category: 'yoga_movement', base_price_cents: 1800, currency: 'USD', duration_minutes: 60, photos: [],
    sessions: [1, 4, 7].map((days, index) => ({
      id: `demo-yoga-${index}`, service_id: 'demo-yoga', starts_at: nextDate(days, 9 + (index % 2) * 3).toISOString(),
      ends_at: nextDate(days, 10 + (index % 2) * 3).toISOString(), location: 'The Sunroom · Salt Lake City', capacity: 10, reserved_seats: 0, status: 'open' as const,
    })),
  },
  {
    id: 'demo-coaching', coach_id: 'demo-coach', coach_name: 'Living Dawn Coach', name: 'Health Coaching Session',
    short_description: 'One-on-one support for building routines that fit your real life.',
    service_type: 'appointment', category: 'health_coaching', base_price_cents: 6500, currency: 'USD', duration_minutes: 60, photos: [],
    sessions: [2, 5].map((days, index) => ({
      id: `demo-coaching-${index}`, service_id: 'demo-coaching', starts_at: nextDate(days, 11 + index * 2).toISOString(),
      ends_at: nextDate(days, 12 + index * 2).toISOString(), location: 'Online · video call', capacity: 1, reserved_seats: 0, status: 'open' as const,
    })),
  },
]

export function getDemoServices(): ServiceListing[] {
  return demoServices
}

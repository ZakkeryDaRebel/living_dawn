import type { ServiceListing } from '../../src/model/types'

export const serviceFixture: ServiceListing = {
  id: 'yoga-1',
  coach_id: 'coach-1',
  coach_name: 'Coach Example',
  name: 'Slow Flow Yoga',
  short_description: 'An all-levels class for a grounded start.',
  service_type: 'group_class',
  category: 'yoga_movement',
  base_price_cents: 1800,
  currency: 'USD',
  duration_minutes: 60,
  photos: [],
  sessions: [{
    id: 'session-1',
    service_id: 'yoga-1',
    starts_at: '2030-05-10T16:00:00.000Z',
    ends_at: '2030-05-10T17:00:00.000Z',
    location: 'The Sunroom',
    capacity: 10,
    reserved_seats: 0,
    status: 'open',
  }],
}

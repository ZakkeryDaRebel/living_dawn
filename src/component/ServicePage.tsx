import { useEffect, useMemo, useState } from 'react'
import { defaultServicePresenterFactory, type ServicePresenterFactory } from '../presenter/ServicePresenter'
import type { ServiceListing, Session } from '../model/types'
import { useSupabaseConnection } from './userInfo/UserInfoHooks'

type SessionListing = { service: ServiceListing; session: Session }

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function formatTime(value: string): string {
  return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(new Date(value))
}

function MonthCalendar({
  month,
  sessionsByDate,
  selectedDate,
  onSelect,
}: {
  month: Date
  sessionsByDate: Map<string, SessionListing[]>
  selectedDate: string
  onSelect: (date: string) => void
}) {
  const firstWeekday = new Date(month.getFullYear(), month.getMonth(), 1).getDay()
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const cells: Array<Date | null> = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => new Date(month.getFullYear(), month.getMonth(), index + 1)),
  ]
  while (cells.length % 7 !== 0) cells.push(null)
  const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(month)

  return <section className="month-calendar" aria-label={monthLabel}>
    <h3>{monthLabel}</h3>
    <div className="calendar-weekdays" aria-hidden="true">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <span key={day}>{day}</span>)}</div>
    <div className="calendar-days">
      {cells.map((date, index) => {
        if (!date) return <span className="calendar-day empty" key={`empty-${index}`} />
        const key = dateKey(date)
        const sessions = sessionsByDate.get(key) ?? []
        const available = sessions.length > 0
        return <button
          className={`calendar-day${available ? ' available' : ''}${key === selectedDate ? ' selected' : ''}`}
          key={key}
          type="button"
          disabled={!available}
          aria-label={`${new Intl.DateTimeFormat('en-US', { dateStyle: 'full' }).format(date)}${available ? `, ${sessions.length} session${sessions.length === 1 ? '' : 's'}` : ', no sessions'}`}
          aria-pressed={key === selectedDate}
          onClick={() => onSelect(key)}
        >
          <span>{date.getDate()}</span>{available && <i aria-hidden="true" />}
        </button>
      })}
    </div>
    <p className="calendar-key"><i aria-hidden="true" /> Dates with sessions</p>
  </section>
}

export function ServicePage({ presenterFactory = defaultServicePresenterFactory }: { presenterFactory?: ServicePresenterFactory } = {}) {
  const isSupabaseConfigured = useSupabaseConnection()
  const [services, setServices] = useState<ServiceListing[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [bookingSession, setBookingSession] = useState<string | null>(null)
  const [chosenDate, setChosenDate] = useState('')
  const [serviceFilter, setServiceFilter] = useState('all')
  const [coachFilter, setCoachFilter] = useState('all')
  const presenter = useMemo(() => presenterFactory({
    showLoading: setLoading,
    showServices: setServices,
    showError: setError,
    showNotice: setNotice,
    showBookingState: setBookingSession,
  }), [presenterFactory])

  useEffect(() => presenter.initialize(), [presenter])

  const months = useMemo(() => {
    const today = new Date()
    return [new Date(today.getFullYear(), today.getMonth(), 1), new Date(today.getFullYear(), today.getMonth() + 1, 1)]
  }, [])
  const visibleMonthKeys = useMemo(() => new Set(months.map(monthKey)), [months])
  const coaches = useMemo(() => {
    const uniqueCoaches = new Map<string, string>()
    services.forEach((service) => uniqueCoaches.set(service.coach_id, service.coach_name || 'Coach'))
    return [...uniqueCoaches.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  }, [services])
  const filteredServices = useMemo(() => services.filter((service) =>
    (serviceFilter === 'all' || service.id === serviceFilter)
    && (coachFilter === 'all' || service.coach_id === coachFilter),
  ), [services, serviceFilter, coachFilter])
  const sessionsByDate = useMemo(() => {
    const grouped = new Map<string, SessionListing[]>()
    filteredServices.forEach((service) => service.sessions.forEach((session) => {
      const startsAt = new Date(session.starts_at)
      if (!visibleMonthKeys.has(monthKey(startsAt))) return
      const key = dateKey(startsAt)
      grouped.set(key, [...(grouped.get(key) ?? []), { service, session }])
    }))
    for (const listings of grouped.values()) listings.sort((a, b) => a.session.starts_at.localeCompare(b.session.starts_at))
    return grouped
  }, [filteredServices, visibleMonthKeys])
  const availableDates = useMemo(() => [...sessionsByDate.keys()].sort(), [sessionsByDate])
  const selectedDate = chosenDate && sessionsByDate.has(chosenDate) ? chosenDate : availableDates[0] ?? ''

  const selectedSessions = sessionsByDate.get(selectedDate) ?? []
  const selectedDateLabel = selectedDate
    ? new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(`${selectedDate}T12:00:00`))
    : ''

  return <>
    <section className="hero-section">
      <div className="hero-copy">
        <p className="eyebrow">A softer place to start</p>
        <h1>Make space for<br /><em>your well-being.</em></h1>
        <p className="hero-description">Personal health coaching and thoughtful movement for the life you’re living right now.</p>
        <a className="button button-dark" href="#offerings">Explore our approach <span aria-hidden="true">↓</span></a>
      </div>
      <div className="hero-art" aria-label="Abstract sunrise over a calm landscape" role="img">
        <div className="sun" />
        <div className="hill hill-back" />
        <div className="hill hill-front" />
        <span className="art-caption">Begin where you are.</span>
      </div>
      <div className="hero-index"><span>01</span> / 04 <span className="index-line" /></div>
    </section>

    <section className="calendar-section" id="calendar">
      <div className="section-heading">
        <div><p className="eyebrow">Come as you are</p><h2>Find a time that feels right.</h2></div>
        <p>Choose a date to see the sessions available this month and next month.</p>
      </div>
      <div className="calendar-filters" aria-label="Filter calendar">
        <label>
          <span>Service</span>
          <select aria-label="Filter by service" value={serviceFilter} onChange={(event) => setServiceFilter(event.target.value)}>
            <option value="all">All services</option>
            {services.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}
          </select>
        </label>
        <label>
          <span>Coach</span>
          <select aria-label="Filter by coach" value={coachFilter} onChange={(event) => setCoachFilter(event.target.value)}>
            <option value="all">All coaches</option>
            {coaches.map(([coachId, name]) => <option key={coachId} value={coachId}>{name}</option>)}
          </select>
        </label>
        {(serviceFilter !== 'all' || coachFilter !== 'all') && <button className="clear-calendar-filters" type="button" onClick={() => { setServiceFilter('all'); setCoachFilter('all') }}>Clear filters</button>}
      </div>
      <p className="payment-note">Reservations are saved to your account. Payment is arranged with the coach for this MVP.</p>
      {!isSupabaseConfigured && <p className="demo-banner">Preview schedule · Connect Supabase to show your live services and sessions.</p>}
      {notice && <p className="notice-banner" role="status">{notice} <a href="#account">View my account →</a></p>}
      {error && <p className="error-banner" role="alert">{error} {error.includes('Sign in') && <a href="#account">Go to my account →</a>}</p>}
      {loading ? <div className="loading-state">Gathering the next opportunities…</div> : <>
        <div className="month-calendar-grid">
          {months.map((month) => <MonthCalendar key={monthKey(month)} month={month} sessionsByDate={sessionsByDate} selectedDate={selectedDate} onSelect={setChosenDate} />)}
        </div>
        <section className="selected-date-sessions" aria-live="polite">
          <div className="selected-date-heading"><p className="eyebrow">Upcoming sessions</p><h3>{selectedDateLabel || 'No dates available yet'}</h3></div>
          {!selectedSessions.length ? <div className="empty-state compact"><h3>{availableDates.length ? 'Choose a highlighted date.' : serviceFilter !== 'all' || coachFilter !== 'all' ? 'No sessions match these filters.' : 'Nothing on the calendar just yet.'}</h3><p>{availableDates.length ? 'Select a date with a dot to see its sessions.' : serviceFilter !== 'all' || coachFilter !== 'all' ? 'Try changing or clearing your service and coach filters.' : 'Check back soon for upcoming classes and one-on-one sessions.'}</p></div> : <div className="calendar-session-list">
            {selectedSessions.map(({ service, session }) => {
              const reservedSeats = session.reserved_seats ?? 0
              const availableSeats = Math.max(0, session.capacity - reservedSeats)
              const isFull = availableSeats === 0
              return <article className="calendar-session-row" key={session.id}>
                <div className="calendar-session-details">
                  <strong>{service.name}</strong>
                  <span>{formatTime(session.starts_at)} – {formatTime(session.ends_at)}</span>
                  <span>{reservedSeats} of {session.capacity} spots booked · {isFull ? 'Fully booked' : `${availableSeats} available`}</span>
                  <p>{session.location || 'Location shared after booking'}</p>
                </div>
                <button className="button button-outline" type="button" disabled={bookingSession === session.id || isFull} onClick={() => void presenter.book(session.id)}>
                  {bookingSession === session.id ? 'Saving…' : isFull ? 'Fully booked' : 'Reserve a spot'} {!isFull && <span aria-hidden="true">↗</span>}
                </button>
              </article>
            })}
          </div>}
        </section>
      </>}
    </section>

    <section className="quote-band"><span className="quote-mark">“</span><blockquote>You don’t have to change everything to feel a little better.</blockquote><p>Start with one small thing that feels possible.</p></section>
  </>
}

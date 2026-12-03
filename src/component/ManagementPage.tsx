import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ManagementPresenter } from '../presenter/ManagementPresenter'
import type {
  AvailabilityOverride,
  CoachProfile,
  ManagerAccess,
  ManagerDashboardData,
  ServiceListing,
  Session,
  WeeklyAvailability,
} from '../model/types'

type TabKey = 'services' | 'sessions' | 'hours'
type ServiceDraft = {
  name: string
  description: string
  type: 'group_class' | 'appointment'
  price: string
  duration: 30 | 60
  published: boolean
  active: boolean
}

const emptyDashboard: ManagerDashboardData = { services: [], sessions: [], weeklyAvailability: [], overrides: [] }
const emptyService: ServiceDraft = { name: '', description: '', type: 'group_class', price: '', duration: 60, published: false, active: true }
const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function toLocalInput(iso: string): string {
  const date = new Date(iso)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function todayLocal(): string {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function localTimeLabel(value: string): string {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

export function ManagementPage() {
  const [access, setAccess] = useState<ManagerAccess>({ userId: null, coachId: null, isCoach: false, isAdmin: false })
  const [coaches, setCoaches] = useState<CoachProfile[]>([])
  const [coachId, setCoachId] = useState('')
  const [data, setData] = useState<ManagerDashboardData>(emptyDashboard)
  const [tab, setTab] = useState<TabKey>('services')
  const [busy, setBusy] = useState(true)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [serviceDraft, setServiceDraft] = useState<ServiceDraft>(emptyService)
  const [editingServiceId, setEditingServiceId] = useState('')
  const [selectedServiceId, setSelectedServiceId] = useState('')
  const [sessionStart, setSessionStart] = useState('')
  const [sessionEnd, setSessionEnd] = useState('')
  const [sessionLocation, setSessionLocation] = useState('')
  const [sessionCapacity, setSessionCapacity] = useState(10)
  const [sessionPrice, setSessionPrice] = useState('')
  const [hoursDay, setHoursDay] = useState(1)
  const [hoursStart, setHoursStart] = useState('09:00')
  const [hoursEnd, setHoursEnd] = useState('17:00')
  const [hoursFrom, setHoursFrom] = useState(todayLocal())
  const [hoursUntil, setHoursUntil] = useState('')
  const [hoursZone, setHoursZone] = useState('America/Denver')
  const [overrideType, setOverrideType] = useState<AvailabilityOverride['override_type']>('day_off')
  const [overrideFrom, setOverrideFrom] = useState(todayLocal())
  const [overrideUntil, setOverrideUntil] = useState(todayLocal())
  const [overrideStart, setOverrideStart] = useState('09:00')
  const [overrideEnd, setOverrideEnd] = useState('17:00')

  const presenter = useMemo(() => new ManagementPresenter({
    showAccess: setAccess,
    showCoachOptions: setCoaches,
    showSelectedCoach: setCoachId,
    showDashboard: setData,
    showBusy: setBusy,
    showMessage: setMessage,
    showError: setError,
  }), [])

  useEffect(() => presenter.initialize(), [presenter])

  const selectedService = data.services.find((service) => service.id === selectedServiceId)

  function beginServiceEdit(service: ServiceListing) {
    setEditingServiceId(service.id)
    setServiceDraft({
      name: service.name,
      description: service.short_description ?? '',
      type: service.service_type,
      price: (service.base_price_cents / 100).toFixed(2),
      duration: service.appointment_duration_minutes === 30 ? 30 : 60,
      published: service.is_published ?? false,
      active: service.is_active ?? true,
    })
    setError('')
    setMessage('')
  }

  function startNewService() {
    setEditingServiceId('')
    setServiceDraft(emptyService)
  }

  function saveService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    const price = Math.round(Number(serviceDraft.price) * 100)
    if (!Number.isFinite(price) || price < 0) {
      setError('Enter a valid non-negative price.')
      return
    }
    const values = {
      name: serviceDraft.name.trim(),
      short_description: serviceDraft.description.trim() || null,
      service_type: serviceDraft.type,
      base_price_cents: price,
      currency: 'USD',
      appointment_duration_minutes: serviceDraft.type === 'appointment' ? serviceDraft.duration : null,
      is_published: serviceDraft.published,
      is_active: serviceDraft.active,
    }
    if (editingServiceId) void presenter.updateService(editingServiceId, values)
    else void presenter.createService(values)
    startNewService()
  }

  function createSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (!selectedService) {
      setError('Choose a service before adding a session.')
      return
    }
    const start = new Date(sessionStart)
    const end = new Date(sessionEnd)
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) {
      setError('Enter a valid start and end time. The end must be later than the start.')
      return
    }
    const priceOverride = sessionPrice.trim() === '' ? null : Math.round(Number(sessionPrice) * 100)
    if (priceOverride !== null && (!Number.isFinite(priceOverride) || priceOverride < 0)) {
      setError('Enter a valid non-negative session price, or leave it blank to use the service price.')
      return
    }
    void presenter.createSession({
      service_id: selectedService.id,
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
      location: sessionLocation.trim() || null,
      capacity: sessionCapacity,
      status: 'open',
      price_override_cents: priceOverride,
    })
  }

  function addWeeklyHours(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    void presenter.createWeeklyAvailability({
      coach_id: coachId,
      day_of_week: hoursDay,
      start_local_time: hoursStart,
      end_local_time: hoursEnd,
      time_zone: hoursZone,
      effective_from: hoursFrom,
      effective_until: hoursUntil || null,
      is_active: true,
    })
  }

  function addOverrides(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    const startDate = new Date(`${overrideFrom}T00:00:00Z`)
    const endDate = new Date(`${overrideUntil}T00:00:00Z`)
    const dayCount = Math.round((endDate.getTime() - startDate.getTime()) / 86_400_000) + 1
    if (!Number.isFinite(dayCount) || dayCount < 1 || dayCount > 366) {
      setError('Choose a date range of 1 to 366 days.')
      return
    }
    const overrides: Omit<AvailabilityOverride, 'id'>[] = Array.from({ length: dayCount }, (_, index) => {
      const date = new Date(startDate.getTime() + index * 86_400_000).toISOString().slice(0, 10)
      return {
        coach_id: coachId,
        local_date: date,
        override_type: overrideType,
        start_local_time: overrideType === 'day_off' ? null : overrideStart,
        end_local_time: overrideType === 'day_off' ? null : overrideEnd,
      }
    })
    void presenter.createOverrides(overrides)
  }

  if (!access.isCoach && !access.isAdmin) {
    return <section className="inner-page"><div className="page-intro"><p className="eyebrow">Coach Studio</p><h1>Access restricted</h1><p>This area is available to assigned coaches and admins.</p><a className="text-link" href="#services">Return to the calendar →</a></div></section>
  }

  return (
    <section className="inner-page management-page">
      <div className="page-intro manager-intro"><p className="eyebrow">{access.isAdmin ? 'Administrator workspace' : 'Your practice'}</p><h1>Coach Studio</h1><p>Manage services, upcoming sessions, and the hours you want to keep.</p></div>
      {access.isAdmin && <label className="coach-picker">Manage coach<select value={coachId} onChange={(event) => void presenter.selectCoach(event.target.value)}>
        {coaches.map((coach) => <option key={coach.profile_id} value={coach.profile_id}>{coach.full_name}</option>)}
      </select></label>}
      {message && <p className="notice-banner" role="status">{message}</p>}
      {error && <p className="error-banner" role="alert">{error}</p>}
      {busy && <p className="loading-state">Loading practice settings…</p>}
      <div className="manager-tabs" role="tablist" aria-label="Coach management">
        <button className={tab === 'services' ? 'manager-tab active' : 'manager-tab'} type="button" onClick={() => setTab('services')}>Services</button>
        <button className={tab === 'sessions' ? 'manager-tab active' : 'manager-tab'} type="button" onClick={() => setTab('sessions')}>Sessions</button>
        <button className={tab === 'hours' ? 'manager-tab active' : 'manager-tab'} type="button" onClick={() => setTab('hours')}>Work hours &amp; time off</button>
      </div>

      {tab === 'services' && <div className="manager-layout">
        <div className="manager-list-panel"><div className="manager-panel-heading"><h2>Services</h2><button className="text-button" type="button" onClick={startNewService}>＋ New service</button></div>
          {data.services.length ? data.services.map((service) => <button className={editingServiceId === service.id ? 'manager-list-item selected' : 'manager-list-item'} key={service.id} type="button" onClick={() => beginServiceEdit(service)}>
            <span><strong>{service.name}</strong><small>{service.service_type === 'group_class' ? 'Group class' : 'Appointment'} · {service.is_active ? 'Active' : 'Inactive'}</small></span><span className="item-arrow">→</span>
          </button>) : <p className="manager-empty">No services yet. Create your first service.</p>}
        </div>
        <form className="manager-form" onSubmit={saveService}>
          <h2>{editingServiceId ? 'Edit service' : 'Create a service'}</h2>
          <label>Service name<input required value={serviceDraft.name} onChange={(event) => setServiceDraft({ ...serviceDraft, name: event.target.value })} /></label>
          <label>Short description<textarea rows={3} value={serviceDraft.description} onChange={(event) => setServiceDraft({ ...serviceDraft, description: event.target.value })} /></label>
          <div className="form-two-columns">
            <label>Type<select value={serviceDraft.type} onChange={(event) => setServiceDraft({ ...serviceDraft, type: event.target.value as ServiceDraft['type'] })}><option value="group_class">Group class</option><option value="appointment">Appointment</option></select></label>
            <label>Price (USD)<input required min="0" step="0.01" type="number" value={serviceDraft.price} onChange={(event) => setServiceDraft({ ...serviceDraft, price: event.target.value })} /></label>
          </div>
          {serviceDraft.type === 'appointment' && <label>Appointment length<select value={serviceDraft.duration} onChange={(event) => setServiceDraft({ ...serviceDraft, duration: Number(event.target.value) as 30 | 60 })}><option value={30}>30 minutes</option><option value={60}>60 minutes</option></select></label>}
          <div className="manager-checkboxes"><label><input type="checkbox" checked={serviceDraft.published} onChange={(event) => setServiceDraft({ ...serviceDraft, published: event.target.checked })} /> Published on the public calendar</label><label><input type="checkbox" checked={serviceDraft.active} onChange={(event) => setServiceDraft({ ...serviceDraft, active: event.target.checked })} /> Available for booking</label></div>
          <div className="manager-form-actions"><button className="button button-dark" type="submit" disabled={busy || !coachId}>{editingServiceId ? 'Save changes' : 'Create service'}</button>{editingServiceId && <button className="text-button" type="button" onClick={startNewService}>Cancel edit</button>}</div>
        </form>
      </div>}

      {tab === 'sessions' && <div className="manager-two-panels">
        <form className="manager-form" onSubmit={createSession}>
          <h2>Add a session</h2>
          <label>Service<select required value={selectedServiceId} onChange={(event) => {
            const service = data.services.find((item) => item.id === event.target.value)
            setSelectedServiceId(event.target.value)
            setSessionCapacity(service?.service_type === 'appointment' ? 1 : 10)
          }}><option value="">Choose a service</option>{data.services.filter((service) => service.is_active).map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}</select></label>
          <div className="form-two-columns"><label>Starts<input required type="datetime-local" value={sessionStart} onChange={(event) => setSessionStart(event.target.value)} /></label><label>Ends<input required type="datetime-local" value={sessionEnd} onChange={(event) => setSessionEnd(event.target.value)} /></label></div>
          <label>Location<input placeholder="Studio address or video call" value={sessionLocation} onChange={(event) => setSessionLocation(event.target.value)} /></label>
          <div className="form-two-columns"><label>Capacity<input required min="1" step="1" type="number" value={sessionCapacity} onChange={(event) => setSessionCapacity(Number(event.target.value))} /></label><label>Price override (optional)<input min="0" step="0.01" type="number" placeholder="Use service price" value={sessionPrice} onChange={(event) => setSessionPrice(event.target.value)} /></label></div>
          <button className="button button-dark" type="submit" disabled={busy || !data.services.length}>Add session</button>
        </form>
        <div className="manager-list-panel"><div className="manager-panel-heading"><h2>Scheduled sessions</h2></div>
          {!data.sessions.length ? <p className="manager-empty">No sessions yet. Add one using the form.</p> : <div className="managed-session-list">{data.sessions.map((session) => <ManagedSessionRow key={session.id} session={session} serviceName={data.services.find((service) => service.id === session.service_id)?.name ?? 'Service'} busy={busy} onSave={(changes) => void presenter.updateSession(session.id, changes)} />)}</div>}
        </div>
      </div>}

      {tab === 'hours' && <div className="hours-layout">
        <div className="manager-two-panels">
          <form className="manager-form" onSubmit={addWeeklyHours}>
            <h2>Permanent weekly hours</h2>
            <p className="manager-help">Add recurring time windows. New schedule versions can start on a date and optionally end on a date.</p>
            <label>Day of week<select value={hoursDay} onChange={(event) => setHoursDay(Number(event.target.value))}>{dayNames.map((day, index) => <option key={day} value={index}>{day}</option>)}</select></label>
            <div className="form-two-columns"><label>Start time<input required type="time" value={hoursStart} onChange={(event) => setHoursStart(event.target.value)} /></label><label>End time<input required type="time" value={hoursEnd} onChange={(event) => setHoursEnd(event.target.value)} /></label></div>
            <div className="form-two-columns"><label>Effective from<input required type="date" value={hoursFrom} onChange={(event) => setHoursFrom(event.target.value)} /></label><label>Effective until<input type="date" value={hoursUntil} onChange={(event) => setHoursUntil(event.target.value)} /></label></div>
            <label>Time zone<input required value={hoursZone} onChange={(event) => setHoursZone(event.target.value)} /></label>
            <button className="button button-dark" type="submit" disabled={busy}>Add weekly hours</button>
          </form>
          <div className="manager-list-panel"><div className="manager-panel-heading"><h2>Current weekly hours</h2></div>
            {!data.weeklyAvailability.length ? <p className="manager-empty">No recurring work hours set.</p> : data.weeklyAvailability.map((hours) => <WeeklyHoursRow key={hours.id} hours={hours} busy={busy} onSave={(changes) => void presenter.updateWeeklyAvailability(hours.id, changes)} onDelete={() => void presenter.deleteWeeklyAvailability(hours.id)} />)}
          </div>
        </div>

        <div className="override-section">
          <div className="section-heading override-heading"><div><p className="eyebrow">Change a specific date</p><h2>Shifts &amp; time off</h2></div><p>Add extra hours, remove a window, replace a day’s schedule, or mark a vacation/day off.</p></div>
          <form className="override-form" onSubmit={addOverrides}>
            <label>Change type<select value={overrideType} onChange={(event) => setOverrideType(event.target.value as AvailabilityOverride['override_type'])}><option value="day_off">Day off / vacation</option><option value="add_time">Add working hours</option><option value="remove_time">Remove working hours</option><option value="replace_day">Replace that day’s hours</option></select></label>
            <div className="form-two-columns"><label>From date<input required type="date" value={overrideFrom} onChange={(event) => setOverrideFrom(event.target.value)} /></label><label>Through date<input required type="date" value={overrideUntil} onChange={(event) => setOverrideUntil(event.target.value)} /></label></div>
            {overrideType !== 'day_off' && <div className="form-two-columns"><label>Start time<input required type="time" value={overrideStart} onChange={(event) => setOverrideStart(event.target.value)} /></label><label>End time<input required type="time" value={overrideEnd} onChange={(event) => setOverrideEnd(event.target.value)} /></label></div>}
            <button className="button button-dark" type="submit" disabled={busy}>Save calendar change</button>
          </form>
          <div className="override-list">{!data.overrides.length ? <p className="manager-empty">No temporary schedule changes.</p> : data.overrides.map((override) => <div className="override-row" key={override.id}>
            <span><strong>{new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${override.local_date}T00:00:00Z`))}</strong><small>{override.override_type.replaceAll('_', ' ')}{override.start_local_time ? ` · ${override.start_local_time.slice(0, 5)}–${override.end_local_time?.slice(0, 5)}` : ''}</small></span>
            <button className="text-button" type="button" disabled={busy} onClick={() => void presenter.deleteOverride(override.id)}>Remove</button>
          </div>)}</div>
          <p className="manager-help availability-note">Availability is stored separately from sessions. If a time-off change affects a session already on the calendar, update or cancel that session in the Sessions tab.</p>
        </div>
      </div>}
    </section>
  )
}

function ManagedSessionRow({ session, serviceName, busy, onSave }: {
  session: Session
  serviceName: string
  busy: boolean
  onSave: (changes: Partial<Session> & { price_override_cents?: number | null }) => void
}) {
  const [startsAt, setStartsAt] = useState(toLocalInput(session.starts_at))
  const [endsAt, setEndsAt] = useState(toLocalInput(session.ends_at))
  const [location, setLocation] = useState(session.location ?? '')
  const [capacity, setCapacity] = useState(session.capacity)
  const [status, setStatus] = useState<Session['status']>(session.status)
  const [price, setPrice] = useState(session.price_override_cents == null ? '' : (session.price_override_cents / 100).toFixed(2))

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const start = new Date(startsAt)
    const end = new Date(endsAt)
    const priceCents = price.trim() === '' ? null : Math.round(Number(price) * 100)
    if (end <= start || capacity < 1 || (priceCents !== null && (!Number.isFinite(priceCents) || priceCents < 0))) return
    onSave({ starts_at: start.toISOString(), ends_at: end.toISOString(), location: location.trim() || null, capacity, status, price_override_cents: priceCents })
  }

  return <form className="managed-session" onSubmit={save}>
    <div className="managed-session-title"><strong>{serviceName}</strong><span>{localTimeLabel(session.starts_at)}</span></div>
    <div className="form-two-columns"><label>Starts<input required type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} /></label><label>Ends<input required type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} /></label></div>
    <label>Location<input value={location} onChange={(event) => setLocation(event.target.value)} /></label>
    <div className="form-two-columns"><label>Capacity<input required min="1" type="number" value={capacity} onChange={(event) => setCapacity(Number(event.target.value))} /></label><label>Status<select value={status} onChange={(event) => setStatus(event.target.value as Session['status'])}><option value="open">Open</option><option value="cancelled">Cancelled</option><option value="completed">Completed</option></select></label></div>
    <label>Price override<input min="0" step="0.01" type="number" placeholder="Use service price" value={price} onChange={(event) => setPrice(event.target.value)} /></label>
    <button className="button button-outline" type="submit" disabled={busy}>Save session</button>
  </form>
}

function WeeklyHoursRow({ hours, busy, onSave, onDelete }: {
  hours: WeeklyAvailability
  busy: boolean
  onSave: (changes: Partial<WeeklyAvailability>) => void
  onDelete: () => void
}) {
  const [day, setDay] = useState(hours.day_of_week)
  const [start, setStart] = useState(hours.start_local_time.slice(0, 5))
  const [end, setEnd] = useState(hours.end_local_time.slice(0, 5))
  const [from, setFrom] = useState(hours.effective_from)
  const [until, setUntil] = useState(hours.effective_until ?? '')
  const [timeZone, setTimeZone] = useState(hours.time_zone)
  const [active, setActive] = useState(hours.is_active)

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSave({ day_of_week: day, start_local_time: start, end_local_time: end, effective_from: from, effective_until: until || null, time_zone: timeZone, is_active: active })
  }

  return <form className="weekly-hours-row" onSubmit={save}>
    <div className="form-two-columns"><label>Day<select value={day} onChange={(event) => setDay(Number(event.target.value))}>{dayNames.map((name, index) => <option key={name} value={index}>{name}</option>)}</select></label><label>Time zone<input value={timeZone} onChange={(event) => setTimeZone(event.target.value)} /></label></div>
    <div className="form-two-columns"><label>Start<input required type="time" value={start} onChange={(event) => setStart(event.target.value)} /></label><label>End<input required type="time" value={end} onChange={(event) => setEnd(event.target.value)} /></label></div>
    <div className="form-two-columns"><label>From<input required type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label><label>Until<input type="date" value={until} onChange={(event) => setUntil(event.target.value)} /></label></div>
    <div className="weekly-row-actions"><label className="inline-checkbox"><input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} /> Active</label><button className="text-button" type="submit" disabled={busy}>Save</button><button className="text-button danger-link" type="button" onClick={onDelete} disabled={busy}>Delete</button></div>
  </form>
}

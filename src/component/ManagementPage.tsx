import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  defaultManagementPresenterFactory,
  type ManagementPresenterFactory,
  type AvailabilityOverrideFormInput,
  type ServiceFormInput,
  type SessionFormInput,
  type WeeklyHoursFormInput,
} from '../presenter/ManagementPresenter'
import type {
  AvailabilityOverride,
  CoachProfile,
  ManagerAccess,
  ManagerDashboardData,
  ManagedSessionBooking,
  ServiceListing,
  Session,
  WeeklyAvailability,
} from '../model/types'
import { emptyManagerDashboard, serviceCategories } from '../model/types'

type TabKey = 'services' | 'sessions' | 'bookings' | 'hours'
const emptyService: ServiceFormInput = { name: '', description: '', type: 'group_class', category: 'other', price: '', duration: '60', published: false, active: true }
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

export function ManagementPage({ presenterFactory = defaultManagementPresenterFactory }: { presenterFactory?: ManagementPresenterFactory } = {}) {
  const [access, setAccess] = useState<ManagerAccess>({ userId: null, coachId: null, isCoach: false, isAdmin: false })
  const [coaches, setCoaches] = useState<CoachProfile[]>([])
  const [coachId, setCoachId] = useState('')
  const [data, setData] = useState<ManagerDashboardData>(emptyManagerDashboard)
  const [tab, setTab] = useState<TabKey>('services')
  const [busy, setBusy] = useState(true)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [serviceDraft, setServiceDraft] = useState<ServiceFormInput>(emptyService)
  const [editingServiceId, setEditingServiceId] = useState('')
  const [serviceImageFiles, setServiceImageFiles] = useState<File[]>([])
  const [serviceImageInputKey, setServiceImageInputKey] = useState(0)
  const [selectedServiceId, setSelectedServiceId] = useState('')
  const [selectedBookingSessionId, setSelectedBookingSessionId] = useState('')
  const [sessionStart, setSessionStart] = useState('')
  const [sessionEnd, setSessionEnd] = useState('')
  const [sessionLocation, setSessionLocation] = useState('')
  const [sessionCapacity, setSessionCapacity] = useState('10')
  const [sessionPrice, setSessionPrice] = useState('')
  const [hoursDay, setHoursDay] = useState('1')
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

  const presenter = useMemo(() => presenterFactory({
    showAccess: setAccess,
    showCoachOptions: setCoaches,
    showSelectedCoach: setCoachId,
    showDashboard: setData,
    showBusy: setBusy,
    showMessage: setMessage,
    showError: setError,
  }), [presenterFactory])

  useEffect(() => presenter.initialize(), [presenter])

  const bookingSessions = useMemo(() => {
    const grouped = new Map<string, { id: string; serviceName: string; startsAt: string; bookingCount: number; rows: ManagedSessionBooking[] }>()
    for (const booking of data.sessionBookings ?? []) {
      const existing = grouped.get(booking.session_id)
      if (existing) existing.rows.push(booking)
      else grouped.set(booking.session_id, {
        id: booking.session_id,
        serviceName: booking.service_name,
        startsAt: booking.starts_at,
        bookingCount: booking.booking_count,
        rows: [booking],
      })
    }
    return [...grouped.values()].sort((a, b) => a.startsAt.localeCompare(b.startsAt))
  }, [data.sessionBookings])
  const selectedBookingSession = bookingSessions.find((session) => session.id === selectedBookingSessionId)

  function beginServiceEdit(service: ServiceListing) {
    setEditingServiceId(service.id)
    setServiceDraft({
      name: service.name,
      description: service.short_description ?? '',
      type: service.service_type,
      category: service.category,
      price: (service.base_price_cents / 100).toFixed(2),
      duration: String(service.duration_minutes),
      published: service.is_published ?? false,
      active: service.is_active ?? true,
    })
    setError('')
    setMessage('')
    setServiceImageFiles([])
    setServiceImageInputKey((key) => key + 1)
  }

  function startNewService() {
    setEditingServiceId('')
    setServiceDraft(emptyService)
    setServiceImageFiles([])
    setServiceImageInputKey((key) => key + 1)
  }

  async function saveService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (!presenter.validateServiceImages(serviceImageFiles)) return
    let savedId: string | null = editingServiceId || null
    const saved = editingServiceId
      ? await presenter.updateService(editingServiceId, serviceDraft)
      : (savedId = await presenter.createServiceWithId(serviceDraft), Boolean(savedId))
    if (!saved || !savedId) return
    if (savedId !== editingServiceId) setEditingServiceId(savedId)
    if (serviceImageFiles.length) {
      const uploaded = await presenter.uploadServiceImages(savedId, serviceImageFiles)
      if (!uploaded) return
    }
    startNewService()
  }

  function createSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    void presenter.createSession({
      serviceId: selectedServiceId,
      startsAt: sessionStart,
      endsAt: sessionEnd,
      location: sessionLocation,
      capacity: sessionCapacity,
      status: 'open',
      priceOverride: sessionPrice,
    })
  }

  function addWeeklyHours(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    void presenter.createWeeklyAvailability({
      dayOfWeek: hoursDay,
      startTime: hoursStart,
      endTime: hoursEnd,
      timeZone: hoursZone,
      effectiveFrom: hoursFrom,
      effectiveUntil: hoursUntil,
      isActive: true,
    })
  }

  function addOverrides(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    const input: AvailabilityOverrideFormInput = {
      from: overrideFrom,
      through: overrideUntil,
      type: overrideType,
      startTime: overrideStart,
      endTime: overrideEnd,
    }
    void presenter.createOverrides(input)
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
        <button className={tab === 'bookings' ? 'manager-tab active' : 'manager-tab'} type="button" onClick={() => setTab('bookings')}>Bookings</button>
        <button className={tab === 'hours' ? 'manager-tab active' : 'manager-tab'} type="button" onClick={() => setTab('hours')}>Work hours &amp; time off</button>
      </div>

      {tab === 'services' && <div className="manager-layout">
        <div className="manager-list-panel"><div className="manager-panel-heading"><h2>Services</h2><button className="text-button" type="button" onClick={startNewService}>＋ New service</button></div>
          <p className="manager-help">Showing all services for this coach. Only active services marked for public listing appear on What we offer and the calendar.</p>
          {data.services.length ? data.services.map((service) => <button className={editingServiceId === service.id ? 'manager-list-item selected' : 'manager-list-item'} key={service.id} type="button" onClick={() => beginServiceEdit(service)}>
            <span><strong>{service.name}</strong><small>{service.service_type === 'group_class' ? 'Group class' : 'Appointment'} · {!service.is_active ? 'Inactive · hidden publicly' : service.is_published ? 'Publicly listed' : 'Draft · hidden publicly'}</small></span><span className="item-arrow">→</span>
          </button>) : <p className="manager-empty">No services yet. Create your first service.</p>}
        </div>
        <form className="manager-form" onSubmit={saveService}>
          <h2>{editingServiceId ? 'Edit service' : 'Create a service'}</h2>
          <label>Service name<input value={serviceDraft.name} onChange={(event) => setServiceDraft({ ...serviceDraft, name: event.target.value })} /></label>
          <label>Short description<textarea rows={3} value={serviceDraft.description} onChange={(event) => setServiceDraft({ ...serviceDraft, description: event.target.value })} /></label>
          <div className="form-two-columns">
            <label>Type<select value={serviceDraft.type} onChange={(event) => setServiceDraft({ ...serviceDraft, type: event.target.value as ServiceFormInput['type'] })}><option value="group_class">Group class</option><option value="appointment">Appointment</option></select></label>
            <label>Price (USD)<input type="number" value={serviceDraft.price} onChange={(event) => setServiceDraft({ ...serviceDraft, price: event.target.value })} /></label>
          </div>
          <div className="form-two-columns">
            <label>Category<select value={serviceDraft.category} onChange={(event) => setServiceDraft({ ...serviceDraft, category: event.target.value as ServiceFormInput['category'] })}>{serviceCategories.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}</select></label>
            <label>Duration (minutes)<input type="number" min="15" max="240" step="15" value={serviceDraft.duration} onChange={(event) => setServiceDraft({ ...serviceDraft, duration: event.target.value })} /></label>
          </div>
          <section className="service-image-manager" aria-label="Service photos">
            <h3>Service photos</h3>
            <p className="manager-help">Add up to 8 JPEG, PNG, or WebP images. Each image can be up to 10 MB.</p>
            {editingServiceId && data.services.find((service) => service.id === editingServiceId)?.photos.length ? <div className="managed-service-photos">
              {data.services.find((service) => service.id === editingServiceId)?.photos.map((photo, index) => <div className="managed-service-photo" key={photo.path}>
                <img src={photo.url} alt={`${serviceDraft.name || 'Service'} photo ${index + 1}`} />
                <button className="text-button" type="button" disabled={busy} onClick={() => void presenter.deleteServiceImage(editingServiceId, photo.path)}>Delete photo</button>
              </div>)}
            </div> : null}
            <label>Add photos<input key={serviceImageInputKey} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => setServiceImageFiles(Array.from(event.target.files ?? []))} /></label>
            {serviceImageFiles.length > 0 && <p className="manager-help">{serviceImageFiles.length} new photo{serviceImageFiles.length === 1 ? '' : 's'} selected. Photos upload when you save.</p>}
          </section>
          <div className="manager-checkboxes"><label><input type="checkbox" checked={serviceDraft.published} onChange={(event) => setServiceDraft({ ...serviceDraft, published: event.target.checked })} /> List on What we offer and the public calendar</label><label><input type="checkbox" checked={serviceDraft.active} onChange={(event) => setServiceDraft({ ...serviceDraft, active: event.target.checked })} /> Active and available for booking</label></div>
          <div className="manager-form-actions"><button className="button button-dark" type="submit" disabled={busy || !coachId}>{editingServiceId ? 'Save changes' : 'Create service'}</button>{editingServiceId && <button className="text-button" type="button" onClick={startNewService}>Cancel edit</button>}</div>
        </form>
      </div>}

      {tab === 'sessions' && <div className="manager-two-panels">
        <form className="manager-form" onSubmit={createSession}>
          <h2>Add a session</h2>
          <label>Service<select required value={selectedServiceId} onChange={(event) => {
            const service = data.services.find((item) => item.id === event.target.value)
            setSelectedServiceId(event.target.value)
            setSessionCapacity(service?.service_type === 'appointment' ? '1' : '10')
          }}><option value="">Choose a service</option>{data.services.filter((service) => service.is_active).map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}</select></label>
          <div className="form-two-columns"><label>Starts<input type="datetime-local" required value={sessionStart} onChange={(event) => setSessionStart(event.target.value)} /></label><label>Ends<input type="datetime-local" required value={sessionEnd} onChange={(event) => setSessionEnd(event.target.value)} /></label></div>
          <label>Location<input placeholder="Studio address or video call" value={sessionLocation} onChange={(event) => setSessionLocation(event.target.value)} /></label>
          <div className="form-two-columns"><label>Capacity<input type="number" min="1" step="1" required value={sessionCapacity} onChange={(event) => setSessionCapacity(event.target.value)} /></label><label>Price override (optional)<input type="number" min="0" step="0.01" placeholder="Use service price" value={sessionPrice} onChange={(event) => setSessionPrice(event.target.value)} /></label></div>
          <button className="button button-dark" type="submit" disabled={busy || !data.services.length}>Add session</button>
        </form>
        <div className="manager-list-panel"><div className="manager-panel-heading"><h2>Scheduled sessions</h2></div>
          {!data.sessions.length ? <p className="manager-empty">No sessions yet. Add one using the form.</p> : <div className="managed-session-list">{data.sessions.map((session) => <ManagedSessionRow key={session.id} session={session} serviceName={data.services.find((service) => service.id === session.service_id)?.name ?? 'Service'} busy={busy} onSave={(changes) => void presenter.updateSession(session.id, { ...changes, serviceId: session.service_id })} />)}</div>}
        </div>
      </div>}

      {tab === 'bookings' && <section className="manager-bookings">
        <div className="manager-list-panel">
          <div className="manager-panel-heading"><div><h2>Session bookings</h2><p className="manager-help">Choose a public upcoming session with at least one confirmed booking.</p></div></div>
          {bookingSessions.length ? <>
            <label className="manager-booking-picker">Session<select aria-label="Choose session bookings" value={selectedBookingSessionId} onChange={(event) => setSelectedBookingSessionId(event.target.value)}>
              <option value="">Choose a session</option>
              {bookingSessions.map((session) => <option key={session.id} value={session.id}>
                {session.serviceName} · {localTimeLabel(session.startsAt)} · {session.bookingCount} {session.bookingCount === 1 ? 'booking' : 'bookings'}
              </option>)}
            </select></label>
            {selectedBookingSession ? <>
              <div className="manager-booking-session-heading">
                <h3>{selectedBookingSession.serviceName}</h3>
                <p>{localTimeLabel(selectedBookingSession.startsAt)} – {new Intl.DateTimeFormat('en-US', { timeStyle: 'short' }).format(new Date(selectedBookingSession.rows[0].ends_at))}</p>
                {selectedBookingSession.rows[0].location && <p>{selectedBookingSession.rows[0].location}</p>}
                <p>{selectedBookingSession.bookingCount} confirmed {selectedBookingSession.bookingCount === 1 ? 'booking' : 'bookings'}</p>
              </div>
              <div className="manager-booking-roster">
                {selectedBookingSession.rows.map((booking) => <article className="manager-booking-person" key={booking.booking_id}>
                  <strong>{booking.customer_name}</strong>
                  {booking.contact_email && <p>Email: <a href={`mailto:${booking.contact_email}`}>{booking.contact_email}</a></p>}
                  {booking.contact_phone && <p>Phone: <a href={`tel:${booking.contact_phone}`}>{booking.contact_phone}</a></p>}
                  {!booking.contact_email && !booking.contact_phone && <p className="manager-help">No contact details were shared for booking notifications.</p>}
                </article>)}
              </div>
              <p className="manager-help">Email or phone is shown only when the customer opted in to notifications through that channel.</p>
            </> : <p className="manager-empty">Choose a session to see its bookings.</p>}
          </> : <p className="manager-empty">{access.isAdmin && coachId !== access.userId ? 'Attendee names and contact details are only available to the assigned active coach.' : 'No public upcoming sessions have a confirmed booking yet.'}</p>}
        </div>
      </section>}

      {tab === 'hours' && <div className="hours-layout">
        <div className="manager-two-panels">
          <form className="manager-form" onSubmit={addWeeklyHours}>
            <h2>Permanent weekly hours</h2>
            <p className="manager-help">Add recurring time windows. New schedule versions can start on a date and optionally end on a date.</p>
            <label>Day of week<select value={hoursDay} onChange={(event) => setHoursDay(event.target.value)}>{dayNames.map((day, index) => <option key={day} value={index}>{day}</option>)}</select></label>
            <div className="form-two-columns"><label>Start time<input type="time" value={hoursStart} onChange={(event) => setHoursStart(event.target.value)} /></label><label>End time<input type="time" value={hoursEnd} onChange={(event) => setHoursEnd(event.target.value)} /></label></div>
            <div className="form-two-columns"><label>Effective from<input type="date" value={hoursFrom} onChange={(event) => setHoursFrom(event.target.value)} /></label><label>Effective until<input type="date" value={hoursUntil} onChange={(event) => setHoursUntil(event.target.value)} /></label></div>
            <label>Time zone<input value={hoursZone} onChange={(event) => setHoursZone(event.target.value)} /></label>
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
            <div className="form-two-columns"><label>From date<input type="date" value={overrideFrom} onChange={(event) => setOverrideFrom(event.target.value)} /></label><label>Through date<input type="date" value={overrideUntil} onChange={(event) => setOverrideUntil(event.target.value)} /></label></div>
            {overrideType !== 'day_off' && <div className="form-two-columns"><label>Start time<input type="time" value={overrideStart} onChange={(event) => setOverrideStart(event.target.value)} /></label><label>End time<input type="time" value={overrideEnd} onChange={(event) => setOverrideEnd(event.target.value)} /></label></div>}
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
  onSave: (changes: Omit<SessionFormInput, 'serviceId'>) => void
}) {
  const [startsAt, setStartsAt] = useState(toLocalInput(session.starts_at))
  const [endsAt, setEndsAt] = useState(toLocalInput(session.ends_at))
  const [location, setLocation] = useState(session.location ?? '')
  const [capacity, setCapacity] = useState(String(session.capacity))
  const [status, setStatus] = useState<Session['status']>(session.status)
  const [price, setPrice] = useState(session.price_override_cents == null ? '' : (session.price_override_cents / 100).toFixed(2))

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSave({ startsAt, endsAt, location, capacity, status, priceOverride: price })
  }

  return <form className="managed-session" onSubmit={save}>
    <div className="managed-session-title"><strong>{serviceName}</strong><span>{localTimeLabel(session.starts_at)}</span></div>
    <div className="form-two-columns"><label>Starts<input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} /></label><label>Ends<input type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} /></label></div>
    <label>Location<input value={location} onChange={(event) => setLocation(event.target.value)} /></label>
    <div className="form-two-columns"><label>Capacity<input type="number" value={capacity} onChange={(event) => setCapacity(event.target.value)} /></label><label>Status<select value={status} onChange={(event) => setStatus(event.target.value as Session['status'])}><option value="open">Open</option><option value="cancelled">Cancelled</option><option value="completed">Completed</option></select></label></div>
    <label>Price override<input type="number" placeholder="Use service price" value={price} onChange={(event) => setPrice(event.target.value)} /></label>
    <button className="button button-outline" type="submit" disabled={busy}>Save session</button>
  </form>
}

function WeeklyHoursRow({ hours, busy, onSave, onDelete }: {
  hours: WeeklyAvailability
  busy: boolean
  onSave: (changes: WeeklyHoursFormInput) => void
  onDelete: () => void
}) {
  const [day, setDay] = useState(String(hours.day_of_week))
  const [start, setStart] = useState(hours.start_local_time.slice(0, 5))
  const [end, setEnd] = useState(hours.end_local_time.slice(0, 5))
  const [from, setFrom] = useState(hours.effective_from)
  const [until, setUntil] = useState(hours.effective_until ?? '')
  const [timeZone, setTimeZone] = useState(hours.time_zone)
  const [active, setActive] = useState(hours.is_active)

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSave({ dayOfWeek: day, startTime: start, endTime: end, effectiveFrom: from, effectiveUntil: until, timeZone, isActive: active })
  }

  return <form className="weekly-hours-row" onSubmit={save}>
    <div className="form-two-columns"><label>Day<select value={day} onChange={(event) => setDay(event.target.value)}>{dayNames.map((name, index) => <option key={name} value={index}>{name}</option>)}</select></label><label>Time zone<input value={timeZone} onChange={(event) => setTimeZone(event.target.value)} /></label></div>
    <div className="form-two-columns"><label>Start<input type="time" value={start} onChange={(event) => setStart(event.target.value)} /></label><label>End<input type="time" value={end} onChange={(event) => setEnd(event.target.value)} /></label></div>
    <div className="form-two-columns"><label>From<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label><label>Until<input type="date" value={until} onChange={(event) => setUntil(event.target.value)} /></label></div>
    <div className="weekly-row-actions"><label className="inline-checkbox"><input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} /> Active</label><button className="text-button" type="submit" disabled={busy}>Save</button><button className="text-button danger-link" type="button" onClick={onDelete} disabled={busy}>Delete</button></div>
  </form>
}

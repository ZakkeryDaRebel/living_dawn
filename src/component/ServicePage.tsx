import { useEffect, useMemo, useState } from 'react'
import { defaultServicePresenterFactory, type ServicePresenterFactory } from '../presenter/ServicePresenter'
import type { ServiceListing } from '../model/types'
import { serviceCategories } from '../model/types'
import { ServicePhotoCarousel } from './ServicePhotoCarousel'
import { useSupabaseConnection } from './userInfo/UserInfoHooks'

function formatDate(value: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('en-US', options).format(new Date(value))
}

function money(cents: number, currency: string): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100)
}

export function ServicePage({ presenterFactory = defaultServicePresenterFactory }: { presenterFactory?: ServicePresenterFactory } = {}) {
  const isSupabaseConfigured = useSupabaseConnection()
  const [services, setServices] = useState<ServiceListing[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [bookingSession, setBookingSession] = useState<string | null>(null)
  const presenter = useMemo(() => presenterFactory({
    showLoading: setLoading,
    showServices: setServices,
    showError: setError,
    showNotice: setNotice,
    showBookingState: setBookingSession,
  }), [presenterFactory])

  useEffect(() => { void presenter.load() }, [presenter])

  return (
    <>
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
          <p>Browse upcoming classes and one-on-one sessions. A little room on your calendar can be a good place to begin.</p>
        </div>
        <p className="payment-note">Reservations are saved to your account. Payment is arranged with the coach for this MVP.</p>
        {!isSupabaseConfigured && <p className="demo-banner">Preview schedule · Connect Supabase to show your live services and sessions.</p>}
        {notice && <p className="notice-banner" role="status">{notice} <a href="#account">View my account →</a></p>}
        {error && <p className="error-banner" role="alert">{error} {error.includes('Sign in') && <a href="#account">Go to my account →</a>}</p>}
        {loading ? <div className="loading-state">Gathering the next opportunities…</div> : services.length === 0 ? (
          <div className="empty-state"><span className="empty-flower">✳</span><h3>Nothing on the calendar just yet.</h3><p>Check back soon, or reach out to learn about upcoming offerings.</p></div>
        ) : (
          <div className="service-list">
            {services.map((service) => <article className="service-card" key={service.id}>
              <ServicePhotoCarousel photos={service.photos} serviceName={service.name} />
              <div className="service-card-intro">
                <div className="service-symbol">{service.service_type === 'group_class' ? '✳' : '◌'}</div>
                <div>
                  <p className="service-type">{serviceCategories.find((category) => category.value === service.category)?.label ?? 'Other'} · {service.service_type === 'group_class' ? 'Group class' : 'One-on-one'}</p>
                  <h3>{service.name}</h3>
                  <p className="service-description">{service.short_description}</p>
                </div>
                <div className="service-price">{money(service.base_price_cents, service.currency)}<small>{service.service_type === 'group_class' ? ` / person · ${service.duration_minutes} min` : ` / ${service.duration_minutes} min`}</small></div>
              </div>
              <div className="session-list">
                {service.sessions.length ? service.sessions.map((session) => (
                  <div className="session-row" key={session.id}>
                    <div className="session-date"><strong>{formatDate(session.starts_at, { weekday: 'short' })}</strong><span>{formatDate(session.starts_at, { month: 'short', day: 'numeric' })}</span></div>
                    <div className="session-time"><strong>{formatDate(session.starts_at, { hour: 'numeric', minute: '2-digit' })}</strong><span>{session.location || 'Location shared after booking'}</span></div>
                    <button className="button button-outline" type="button" disabled={bookingSession === session.id} onClick={() => void presenter.book(session.id)}>
                      {bookingSession === session.id ? 'Saving…' : 'Reserve a spot'} <span aria-hidden="true">↗</span>
                    </button>
                  </div>
                )) : <p className="no-sessions">No upcoming times listed. Check back soon.</p>}
              </div>
            </article>)}
          </div>
        )}
      </section>

      <section className="quote-band"><span className="quote-mark">“</span><blockquote>You don’t have to change everything to feel a little better.</blockquote><p>Start with one small thing that feels possible.</p></section>
    </>
  )
}

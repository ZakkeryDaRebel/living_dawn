import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { AccountPresenter } from '../presenter/AccountPresenter'
import type { Booking } from '../model/types'
import { supabaseService } from '../model/SupabaseService'

export function AccountPage() {
  const [email, setEmail] = useState<string | null>(supabaseService.currentUserEmail)
  const [bookings, setBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in')
  const [name, setName] = useState('')
  const [formEmail, setFormEmail] = useState('')
  const [password, setPassword] = useState('')
  const presenter = useMemo(() => new AccountPresenter({
    showEmail: setEmail, showBookings: setBookings, showLoading: setLoading,
    showMessage: setMessage, showError: setError,
  }), [])

  useEffect(() => { void presenter.load() }, [presenter])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(''); setMessage('')
    if (mode === 'sign-up') void presenter.signUp(name, formEmail, password)
    else void presenter.signIn(formEmail, password)
  }

  return (
    <section className="inner-page account-page">
      <div className="page-intro"><p className="eyebrow">Your own little corner</p><h1>My account</h1><p>Keep track of the time you’ve made for yourself.</p></div>
      {!supabaseService.isConfigured() && <p className="demo-banner">Account access will be available when Supabase is connected.</p>}
      {error && <p className="error-banner" role="alert">{error}</p>}
      {message && <p className="notice-banner" role="status">{message}</p>}
      {email ? <div className="account-card">
        <div className="account-heading"><div><p className="service-type">SIGNED IN AS</p><h2>{email}</h2></div><button className="text-button" type="button" onClick={() => void presenter.signOut()}>Sign out</button></div>
        <h3 className="subheading">Your bookings</h3>
        {loading ? <p className="loading-state">Loading your bookings…</p> : bookings.length ? <div className="booking-list">{bookings.map((booking) => <article className="booking-row" key={booking.id}>
          <div><p className="service-type">{booking.status.replaceAll('_', ' ')}</p><h3>{booking.session?.service?.name ?? 'Session'}</h3><p>{booking.session ? new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(booking.session.starts_at)) : 'Time to be confirmed'}</p></div>
          <strong>{new Intl.NumberFormat('en-US', { style: 'currency', currency: booking.currency }).format(booking.total_cents / 100)}</strong>
        </article>)}</div> : <div className="empty-state compact"><h3>No bookings yet.</h3><p>When you’re ready, we’ll save your spot here.</p><a className="text-link" href="#services">Browse the calendar →</a></div>}
      </div> : <div className="auth-card">
        <div className="auth-tabs"><button className={mode === 'sign-in' ? 'auth-tab active' : 'auth-tab'} onClick={() => setMode('sign-in')} type="button">Sign in</button><button className={mode === 'sign-up' ? 'auth-tab active' : 'auth-tab'} onClick={() => setMode('sign-up')} type="button">Create an account</button></div>
        <form onSubmit={submit}>
          {mode === 'sign-up' && <label>Your name<input required autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} /></label>}
          <label>Email address<input required type="email" autoComplete="email" value={formEmail} onChange={(event) => setFormEmail(event.target.value)} /></label>
          <label>Password<input required minLength={8} type="password" autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          <button className="button button-dark form-submit" type="submit" disabled={!supabaseService.isConfigured()}>{mode === 'sign-up' ? 'Create account' : 'Sign in'} <span aria-hidden="true">↗</span></button>
          {!supabaseService.isConfigured() && <p className="form-hint">Add your Supabase URL and anon key to a local <code>.env</code> file to enable accounts.</p>}
        </form>
      </div>}
    </section>
  )
}

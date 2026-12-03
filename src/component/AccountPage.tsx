import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { defaultAccountPresenterFactory, type AccountPresenterFactory } from '../presenter/AccountPresenter'
import type { Booking } from '../model/types'
import { useSupabaseConnection } from './userInfo/UserInfoHooks'

type AuthMode = 'sign-in' | 'sign-up' | 'magic-link' | 'forgot-password'

export function AccountPage({ presenterFactory = defaultAccountPresenterFactory }: { presenterFactory?: AccountPresenterFactory } = {}) {
  const isSupabaseConfigured = useSupabaseConnection()
  const [email, setEmail] = useState<string | null>(null)
  const [bookings, setBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [mode, setMode] = useState<AuthMode>('sign-in')
  const [passwordReset, setPasswordReset] = useState(false)
  const [name, setName] = useState('')
  const [formEmail, setFormEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const presenter = useMemo(() => presenterFactory({
    showEmail: setEmail,
    showBookings: setBookings,
    showLoading: setLoading,
    showMessage: setMessage,
    showError: setError,
    showPasswordResetForm: setPasswordReset,
  }), [presenterFactory])

  useEffect(() => presenter.initialize(), [presenter])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (passwordReset) {
      if (password !== confirmPassword) {
        setError('Those passwords don’t match.')
        return
      }
      void presenter.updatePassword(password)
    } else if (mode === 'sign-up') {
      void presenter.signUp(name, formEmail, password)
    } else if (mode === 'sign-in') {
      void presenter.signIn(formEmail, password)
    } else if (mode === 'magic-link') {
      void presenter.sendMagicLink(formEmail)
    } else {
      void presenter.sendPasswordReset(formEmail)
    }
  }

  function selectMode(nextMode: AuthMode) {
    setMode(nextMode)
    setError('')
    setMessage('')
  }

  return (
    <section className="inner-page account-page">
      <div className="page-intro"><p className="eyebrow">Your own little corner</p><h1>My account</h1><p>Keep track of the time you’ve made for yourself.</p></div>
      {error && <p className="error-banner" role="alert">{error}</p>}
      {message && <p className="notice-banner" role="status">{message}</p>}

      {passwordReset ? <div className="auth-card">
        <h2 className="subheading">Choose a new password</h2>
        <form onSubmit={submit}>
          <label>New password<input required minLength={8} type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          <label>Confirm new password<input required minLength={8} type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></label>
          <button className="button button-dark form-submit" type="submit">Update password <span aria-hidden="true">↗</span></button>
        </form>
      </div> : email ? <div className="account-card">
        <div className="account-heading"><div><p className="service-type">SIGNED IN AS</p><h2>{email}</h2></div><button className="text-button" type="button" onClick={() => void presenter.signOut()}>Sign out</button></div>
        <h3 className="subheading">Your bookings</h3>
        {loading ? <p className="loading-state">Loading your bookings…</p> : bookings.length ? <div className="booking-list">{bookings.map((booking) => <article className="booking-row" key={booking.id}>
          <div><p className="service-type">{booking.status.replaceAll('_', ' ')}</p><h3>{booking.session?.service?.name ?? 'Session'}</h3><p>{booking.session ? new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(booking.session.starts_at)) : 'Time to be confirmed'}</p></div>
          <strong>{new Intl.NumberFormat('en-US', { style: 'currency', currency: booking.currency }).format(booking.total_cents / 100)}</strong>
        </article>)}</div> : <div className="empty-state compact"><h3>No bookings yet.</h3><p>When you’re ready, we’ll save your spot here.</p><a className="text-link" href="#services">Browse the calendar →</a></div>}
      </div> : <div className="auth-card">
        {mode === 'sign-in' || mode === 'sign-up' ? <div className="auth-tabs">
          <button className={mode === 'sign-in' ? 'auth-tab active' : 'auth-tab'} onClick={() => selectMode('sign-in')} type="button">Sign in</button>
          <button className={mode === 'sign-up' ? 'auth-tab active' : 'auth-tab'} onClick={() => selectMode('sign-up')} type="button">Create an account</button>
        </div> : <div className="auth-heading-row"><h2 className="subheading">{mode === 'magic-link' ? 'Sign in with an email link' : 'Reset your password'}</h2><button className="text-button" type="button" onClick={() => selectMode('sign-in')}>Back to sign in</button></div>}
        <form onSubmit={submit}>
          {mode === 'sign-up' && <label>Your name<input required autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} /></label>}
          <label>Email address<input required type="email" autoComplete="email" value={formEmail} onChange={(event) => setFormEmail(event.target.value)} /></label>
          {(mode === 'sign-in' || mode === 'sign-up') && <label>Password<input required minLength={8} type="password" autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} /></label>}
          <button className="button button-dark form-submit" type="submit" disabled={!isSupabaseConfigured}>
            {mode === 'sign-up' ? 'Create account' : mode === 'sign-in' ? 'Sign in' : mode === 'magic-link' ? 'Email me a sign-in link' : 'Email me a reset link'} <span aria-hidden="true">↗</span>
          </button>
        </form>
        {mode === 'sign-in' && <>
          <div className="auth-links"><button className="text-button" type="button" onClick={() => selectMode('forgot-password')}>Forgot password?</button><button className="text-button" type="button" onClick={() => selectMode('magic-link')}>Use a magic link</button></div>
          <div className="auth-divider"><span>or</span></div>
          <button className="google-button" type="button" onClick={() => { setError(''); setMessage(''); void presenter.signInWithGoogle() }} disabled={!isSupabaseConfigured}><span className="google-mark">G</span> Continue with Google</button>
        </>}
        {mode === 'sign-up' && <p className="form-hint">We’ll email you a verification link before your account can sign in.</p>}
        {mode === 'magic-link' && <p className="form-hint">We’ll send a sign-in link to an existing account at that address.</p>}
        {!isSupabaseConfigured && <p className="form-hint">Add your Supabase URL and publishable key to <code>config.public.json</code> to enable accounts.</p>}
      </div>}
    </section>
  )
}

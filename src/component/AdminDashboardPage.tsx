import { useEffect, useMemo, useState } from 'react'
import { defaultAdminPresenterFactory, type AdminPresenterFactory } from '../presenter/AdminPresenter'
import type { AdminCoachProfile, AdminDashboardData, CoachServiceDisposition } from '../model/types'
import { useUserInfo } from './userInfo/UserInfoHooks'

const emptyData: AdminDashboardData = {
  metrics: { registered_customers: 0, registrations_7d: 0, deletions_7d: 0, registrations_month: 0, deletions_month: 0 },
  monthlyRevenue: [],
  pendingPayments: [],
  users: [],
}

function money(cents: number, currency: string): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100)
}

function dateLabel(value: string): string {
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(new Date(`${value.slice(0, 7)}-01T12:00:00`))
}

function timestampLabel(value: string): string {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

export function AdminDashboardPage({ presenterFactory = defaultAdminPresenterFactory }: { presenterFactory?: AdminPresenterFactory } = {}) {
  const userInfo = useUserInfo()
  const [data, setData] = useState<AdminDashboardData>(emptyData)
  const [allowed, setAllowed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [selectedUser, setSelectedUser] = useState('')
  const [coach, setCoach] = useState<AdminCoachProfile | null>(null)
  const [confirmationUser, setConfirmationUser] = useState('')
  const [activate, setActivate] = useState(false)
  const [disposition, setDisposition] = useState<CoachServiceDisposition>('keep')
  const [transferTo, setTransferTo] = useState('')
  const [confirmationText, setConfirmationText] = useState('')
  const [coachName, setCoachName] = useState('')
  const [coachBio, setCoachBio] = useState('')
  const [coachCredentials, setCoachCredentials] = useState('')
  const [coachSpecialties, setCoachSpecialties] = useState('')
  const [coachPhotoUrl, setCoachPhotoUrl] = useState('')

  const presenter = useMemo(() => presenterFactory({
    showError: setError,
    showAdminAccess: setAllowed,
    showLoading: setLoading,
    showDashboard: setData,
    showSelectedUser: setSelectedUser,
    showCoachProfile: setCoach,
    showBusy: setBusy,
    showMessage: (value) => { setMessage(value); setError('') },
  }), [presenterFactory])

  useEffect(() => presenter.initialize(), [presenter])

  useEffect(() => {
    if (!coach) return
    setCoachName(coach.full_name)
    setCoachBio(coach.bio ?? '')
    setCoachCredentials(coach.credentials ?? '')
    setCoachSpecialties(coach.specialties.join(', '))
    setCoachPhotoUrl(coach.profile_image_url ?? '')
  }, [coach])

  const confirmRole = () => {
    if (!confirmationUser || confirmationText !== (activate ? 'ACTIVATE COACH' : 'DEACTIVATE COACH')) return
    void presenter.setCoachRole(confirmationUser, activate, disposition, transferTo || null)
    setConfirmationUser('')
    setConfirmationText('')
    setTransferTo('')
  }

  const coachOptions = data.users.filter((user) => user.role === 'Coach' && user.user_id !== confirmationUser)
  const currentMonthRevenue = data.monthlyRevenue.filter((row) => row.revenue_month.slice(0, 7) === new Date().toISOString().slice(0, 7))

  if (!userInfo.isAdmin && !allowed) {
    return <section className="inner-page"><div className="page-intro"><p className="eyebrow">Admin Dashboard</p><h1>Access restricted</h1><p>This page is available to administrators only.</p><a className="text-link" href="#services">Return to the calendar →</a></div></section>
  }

  return <section className="inner-page admin-dashboard">
    <div className="page-intro"><p className="eyebrow">Private workspace</p><h1>Admin Dashboard</h1><p>Review account trends, revenue, pending payments, and coach access. Customer contact and account details are not shown here.</p></div>
    {message && <p className="notice-banner" role="status">{message}</p>}
    {error && <p className="error-banner" role="alert">{error}</p>}
    {loading ? <p className="loading-state">Loading administrator information…</p> : !allowed ? <div className="empty-state compact"><h3>Access restricted</h3><p>This page is available to administrators only.</p></div> : <>
      <section className="admin-panel" aria-labelledby="admin-account-metrics">
        <div className="admin-section-heading"><div><p className="eyebrow">Accounts</p><h2 id="admin-account-metrics">Registration overview</h2></div></div>
        <div className="admin-metric-grid">
          <article className="admin-metric"><span>Registered customers</span><strong>{data.metrics.registered_customers}</strong></article>
          <article className="admin-metric"><span>New registrations · past 7 days</span><strong>{data.metrics.registrations_7d}</strong></article>
          <article className="admin-metric"><span>Account deletions · past 7 days</span><strong>{data.metrics.deletions_7d}</strong></article>
          <article className="admin-metric"><span>New registrations · this month</span><strong>{data.metrics.registrations_month}</strong></article>
          <article className="admin-metric"><span>Account deletions · this month</span><strong>{data.metrics.deletions_month}</strong></article>
        </div>
        <p className="admin-footnote">Trend counts include events recorded since account activity tracking was enabled.</p>
      </section>

      <section className="admin-panel" aria-labelledby="admin-revenue">
        <div className="admin-section-heading"><div><p className="eyebrow">Payments</p><h2 id="admin-revenue">Revenue by month</h2></div></div>
        {currentMonthRevenue.length > 0 && <p className="admin-current-revenue">This month: {currentMonthRevenue.map((row) => money(row.revenue_cents, row.currency)).join(' · ')}</p>}
        {!data.monthlyRevenue.length ? <p className="admin-empty">No completed revenue recorded in the past 12 months.</p> : <div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Month</th><th>Currency</th><th>Net revenue</th></tr></thead><tbody>
          {data.monthlyRevenue.map((row) => <tr key={`${row.revenue_month}-${row.currency}`}><td>{dateLabel(row.revenue_month)}</td><td>{row.currency}</td><td>{money(row.revenue_cents, row.currency)}</td></tr>)}
        </tbody></table></div>}
        <p className="admin-footnote">Revenue includes paid payments less processed refunds.</p>
      </section>

      <section className="admin-panel" aria-labelledby="admin-pending-payments">
        <div className="admin-section-heading"><div><p className="eyebrow">Awaiting payment</p><h2 id="admin-pending-payments">Pending payments</h2></div></div>
        {!data.pendingPayments.length ? <p className="admin-empty">There are no pending payments.</p> : <div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Service</th><th>Session</th><th>Amount</th><th>Method</th><th>Status</th></tr></thead><tbody>
          {data.pendingPayments.map((payment) => <tr key={payment.payment_id}><td>{payment.service_name}</td><td>{timestampLabel(payment.session_starts_at)}</td><td>{money(payment.amount_cents, payment.currency)}</td><td>{payment.method.replaceAll('_', ' ')}</td><td><span className="admin-status">{payment.status}</span></td></tr>)}
        </tbody></table></div>}
      </section>

      <section className="admin-panel" aria-labelledby="admin-users">
        <div className="admin-section-heading"><div><p className="eyebrow">Access management</p><h2 id="admin-users">Users</h2></div><p>Only names and roles are listed here.</p></div>
        <div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Name</th><th>Role</th><th>Actions</th></tr></thead><tbody>
          {data.users.map((user) => <tr key={user.user_id}>
            <td>{user.full_name}</td><td>{user.role}</td><td><div className="admin-row-actions">
              {user.role !== 'Admin' && <button className="text-button" type="button" disabled={busy} onClick={() => {
                setConfirmationUser(user.user_id)
                setActivate(user.role === 'Customer')
                setDisposition('keep')
                setConfirmationText('')
                setTransferTo('')
                setError('')
              }}>{user.role === 'Coach' ? 'Deactivate coach' : user.role === 'Coach (inactive)' ? 'Reactivate coach' : 'Add coach role'}</button>}
              {user.role.startsWith('Coach') && <button className="text-button" type="button" disabled={busy} onClick={() => { setError(''); void presenter.selectCoach(user.user_id) }}>Edit coach profile</button>}
            </div></td>
          </tr>)}
        </tbody></table></div>
      </section>

      {confirmationUser && <section className="admin-confirm-panel" aria-labelledby="coach-role-confirm-title">
        <p className="eyebrow">Confirm role change</p><h2 id="coach-role-confirm-title">{activate ? 'Activate coach access?' : 'Deactivate coach access?'}</h2>
        <p>{activate ? 'This grants the selected user coach access to Coach Studio.' : 'Choose what should happen to this coach’s services. Services with booking history are preserved when deletion is selected.'}</p>
        {!activate && <div className="admin-confirm-options">
          <label>Services<select value={disposition} onChange={(event) => setDisposition(event.target.value as CoachServiceDisposition)}>
            <option value="keep">Deactivate services and retain them</option>
            <option value="transfer">Transfer services to another active coach</option>
            <option value="delete">Delete services where history allows</option>
          </select></label>
          {disposition === 'transfer' && <label>Transfer to<select value={transferTo} onChange={(event) => setTransferTo(event.target.value)}><option value="">Choose an active coach</option>{coachOptions.map((user) => <option key={user.user_id} value={user.user_id}>{user.full_name}</option>)}</select></label>}
        </div>}
        <label className="admin-confirm-phrase">Type <strong>{activate ? 'ACTIVATE COACH' : 'DEACTIVATE COACH'}</strong> to confirm<input value={confirmationText} onChange={(event) => setConfirmationText(event.target.value)} autoComplete="off" /></label>
        <div className="admin-actions"><button className="button button-dark" type="button" disabled={busy || confirmationText !== (activate ? 'ACTIVATE COACH' : 'DEACTIVATE COACH') || (!activate && disposition === 'transfer' && !transferTo)} onClick={confirmRole}>Confirm {activate ? 'activation' : 'deactivation'}</button><button className="text-button" type="button" disabled={busy} onClick={() => { setConfirmationUser(''); setConfirmationText('') }}>Cancel</button></div>
      </section>}

      {coach && <section className="admin-panel" aria-labelledby="admin-coach-profile-title">
        <div className="admin-section-heading"><div><p className="eyebrow">Coach profile</p><h2 id="admin-coach-profile-title">Edit coach information</h2></div><button className="text-button" type="button" onClick={() => { setCoach(null); setSelectedUser('') }}>Close</button></div>
        <form className="admin-coach-form" onSubmit={(event) => { event.preventDefault(); void presenter.updateCoachProfile({ userId: selectedUser, fullName: coachName, bio: coachBio, credentials: coachCredentials, specialties: coachSpecialties.split(','), profileImageUrl: coachPhotoUrl }) }}>
          <label>Name<input value={coachName} onChange={(event) => setCoachName(event.target.value)} required maxLength={120} /></label>
          <label>Biography<textarea value={coachBio} onChange={(event) => setCoachBio(event.target.value)} rows={3} maxLength={2000} /></label>
          <label>Credentials<input value={coachCredentials} onChange={(event) => setCoachCredentials(event.target.value)} maxLength={300} /></label>
          <label>Specialties <span>(separate with commas)</span><input value={coachSpecialties} onChange={(event) => setCoachSpecialties(event.target.value)} maxLength={1000} /></label>
          <label>Profile photo URL<input type="url" value={coachPhotoUrl} onChange={(event) => setCoachPhotoUrl(event.target.value)} placeholder="https://…" /></label>
          <div className="admin-actions"><button className="button button-dark" type="submit" disabled={busy}>Save coach information</button><button className="text-button" type="button" disabled={busy} onClick={() => { setCoach(null); setSelectedUser('') }}>Cancel</button></div>
        </form>
      </section>}
    </>}
  </section>
}

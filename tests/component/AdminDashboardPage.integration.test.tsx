/** @jest-environment jsdom */
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AdminDashboardPage } from '../../src/component/AdminDashboardPage'
import { UserInfoContext } from '../../src/component/userInfo/UserInfoContexts'
import type { AdminBlogPost, AdminCoachProfile, AdminDashboardData } from '../../src/model/types'
import type { AdminDashboardView, AdminPresenter } from '../../src/presenter/AdminPresenter'

const adminUserInfo = { userId: 'admin-1', email: 'admin@test.local', isCoach: false, isAdmin: true, isLoading: false }
const coach: AdminCoachProfile = {
  user_id: 'coach-1', full_name: 'Maya Chen', bio: 'A steady approach.', credentials: 'NBC-HWC',
  specialties: ['movement'], profile_image_url: null, is_active: true,
}
const blogPost: AdminBlogPost = {
  id: 'post-1', slug: 'rest-and-reset', title: 'Rest and reset', excerpt: 'An easy start.',
  body_markdown: '## Begin gently\n\nA paragraph.', cover_image_url: null,
  status: 'draft', embedding_status: 'pending', published_at: null,
  created_at: '2030-01-01T00:00:00Z', updated_at: '2030-01-01T00:00:00Z',
}

const businessData: AdminDashboardData = {
  metrics: { registered_customers: 12, registrations_7d: 2, deletions_7d: 1, registrations_month: 5, deletions_month: 1 },
  monthlyRevenue: [{ revenue_month: '2030-02-01', currency: 'USD', revenue_cents: 5425 }],
  pendingPayments: [{
    payment_id: 'payment-1', status: 'pending', method: 'cash', amount_cents: 1800, currency: 'USD',
    created_at: '2030-02-01T10:00:00Z', service_name: 'Slow Flow Yoga', session_starts_at: '2030-02-02T10:00:00Z',
  }],
  users: [
    { user_id: 'customer-1', full_name: 'Customer One', role: 'Customer' },
    { user_id: 'coach-1', full_name: 'Maya Chen', role: 'Coach' },
    { user_id: 'coach-2', full_name: 'Jordan Reyes', role: 'Coach' },
    { user_id: 'admin-1', full_name: 'Admin Name', role: 'Admin' },
  ],
}

const emptyBusinessData: AdminDashboardData = {
  metrics: { registered_customers: 0, registrations_7d: 0, deletions_7d: 0, registrations_month: 0, deletions_month: 0 },
  monthlyRevenue: [],
  pendingPayments: [],
  users: [],
}

function renderAdmin(data = businessData, isAdmin = true, initialPosts: AdminBlogPost[] = []) {
  let view: AdminDashboardView
  let posts = initialPosts
  const actions = {
    initialize: jest.fn(() => {
      view.showAdminAccess(isAdmin)
      view.showDashboard(data)
      view.showLoading(false)
      return jest.fn()
    }),
    loadBlogPosts: jest.fn(async () => view.showBlogPosts(posts)),
    selectCoach: jest.fn(async (userId: string) => {
      view.showSelectedUser(userId)
      view.showCoachProfile(coach)
    }),
    updateCoachProfile: jest.fn(async () => view.showMessage('Coach information saved.')),
    setCoachRole: jest.fn(async () => view.showMessage('Coach role updated.')),
    saveBlogPost: jest.fn(async (input: { id: string | null; title: string; slug: string; excerpt: string; body_markdown: string; cover_image_url: string; status: 'draft' | 'published' }) => {
      view.showMessage(input.status === 'published' ? 'Blog post published.' : 'Draft saved.')
      posts = [{ ...blogPost, ...input, id: input.id ?? 'post-new', published_at: input.status === 'published' ? '2030-03-01T00:00:00Z' : null }]
      view.showBlogPosts(posts)
    }),
    retryBlogEmbeddings: jest.fn(async () => view.showMessage('Paragraph embeddings are up to date.')),
  }
  const presenterFactory = (viewPort: AdminDashboardView) => {
    view = viewPort
    return actions as unknown as AdminPresenter
  }
  const result = render(<UserInfoContext.Provider value={adminUserInfo}>
    <AdminDashboardPage presenterFactory={presenterFactory} />
  </UserInfoContext.Provider>)
  return { ...result, actions }
}

describe('AdminDashboardPage', () => {
  it('shows a restricted page to non-admins', () => {
    renderAdmin(businessData, false)
    expect(screen.getByRole('heading', { name: 'Access restricted' })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Blog' })).not.toBeInTheDocument()
  })

  it('shows business metrics, aggregate revenue, pending payments, and only user names and roles', async () => {
    renderAdmin()
    expect(await screen.findByRole('heading', { name: 'Registration overview' })).toBeInTheDocument()
    expect(screen.getByText('12')).toBeInTheDocument()
    expect(screen.getByText('$54.25')).toBeInTheDocument()
    expect(screen.getByText('Slow Flow Yoga')).toBeInTheDocument()
    expect(screen.getByText('Customer One')).toBeInTheDocument()
    expect(screen.getAllByText('Coach')).toHaveLength(2)
    expect(screen.queryByText('customer-1')).not.toBeInTheDocument()
    expect(screen.queryByText('admin@test.local')).not.toBeInTheDocument()
  })

  it('shows helpful empty states when there is no revenue, no pending payment, or no user to manage', async () => {
    renderAdmin(emptyBusinessData)

    expect(await screen.findByRole('heading', { name: 'Registration overview' })).toBeInTheDocument()
    expect(screen.getByText('No completed revenue recorded in the past 12 months.')).toBeInTheDocument()
    expect(screen.getByText('There are no pending payments.')).toBeInTheDocument()
    expect(screen.getByRole('table', { name: '' }).querySelector('tbody')).toBeEmptyDOMElement()
  })

  it('requires a disposition, transfer target, and typed phrase before deactivating a coach', async () => {
    const user = userEvent.setup()
    const { actions } = renderAdmin()
    await screen.findByRole('heading', { name: 'Registration overview' })
    const coachRow = screen.getByText('Maya Chen').closest('tr')!
    await user.click(within(coachRow).getByRole('button', { name: 'Deactivate coach' }))
    expect(screen.getByRole('button', { name: 'Confirm deactivation' })).toBeDisabled()
    await user.selectOptions(screen.getByLabelText('Services'), 'transfer')
    await user.selectOptions(screen.getByLabelText('Transfer to'), 'coach-2')
    await user.type(screen.getByLabelText(/Type DEACTIVATE COACH to confirm/), 'DEACTIVATE COACH')
    expect(screen.getByRole('button', { name: 'Confirm deactivation' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Confirm deactivation' }))
    expect(actions.setCoachRole).toHaveBeenCalledWith('coach-1', false, 'transfer', 'coach-2')
  })

  it('loads and saves coach profile fields without exposing customer account fields', async () => {
    const user = userEvent.setup()
    const { actions } = renderAdmin()
    await screen.findByRole('heading', { name: 'Registration overview' })
    const row = screen.getByText('Maya Chen').closest('tr')!
    await user.click(within(row).getByRole('button', { name: 'Edit coach profile' }))
    expect(await screen.findByRole('heading', { name: 'Edit coach information' })).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Biography'))
    await user.type(screen.getByLabelText('Biography'), 'New bio')
    await user.click(screen.getByRole('button', { name: 'Save coach information' }))
    expect(actions.updateCoachProfile).toHaveBeenCalledWith(expect.objectContaining({
      userId: 'coach-1', fullName: 'Maya Chen', bio: 'New bio', specialties: ['movement'],
    }))
    expect(screen.queryByLabelText(/email/i)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/phone/i)).not.toBeInTheDocument()
  })

  it('creates a Markdown post, previews it, and publishes it from the Blog section', async () => {
    const user = userEvent.setup()
    const { actions } = renderAdmin()
    await screen.findByRole('heading', { name: 'Registration overview' })
    await user.click(screen.getByRole('tab', { name: 'Blog' }))
    expect(await screen.findByRole('heading', { name: 'Blog posts' })).toBeInTheDocument()
    await user.type(screen.getByLabelText('Title'), 'A Gentle Start')
    expect(screen.getByPlaceholderText('a-gentle-start-to-yoga')).toHaveValue('a-gentle-start')
    await user.type(screen.getByLabelText('Summary'), 'A thoughtful introduction.')
    await user.type(screen.getByLabelText(/Article content/), '## Begin here\n\nTake one small step.')
    await user.click(screen.getByRole('button', { name: 'Preview' }))
    expect(screen.getByRole('heading', { name: 'Begin here' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Edit Markdown' }))
    await user.click(screen.getByRole('button', { name: 'Publish post' }))
    expect(actions.saveBlogPost).toHaveBeenCalledWith(expect.objectContaining({
      id: null, title: 'A Gentle Start', slug: 'a-gentle-start', excerpt: 'A thoughtful introduction.',
      body_markdown: '## Begin here\n\nTake one small step.', status: 'published',
    }))
    expect(await screen.findByRole('status')).toHaveTextContent('Blog post published.')
  })

  it('edits a post, saves a draft, and retries embeddings that are not ready', async () => {
    const user = userEvent.setup()
    const { actions } = renderAdmin(businessData, true, [blogPost])
    await screen.findByRole('heading', { name: 'Registration overview' })
    await user.click(screen.getByRole('tab', { name: 'Blog' }))
    const postTitle = await screen.findByText('Rest and reset')
    const postRow = postTitle.closest('.admin-blog-post-row')!
    await user.click(within(postRow).getByRole('button', { name: 'Retry embeddings' }))
    expect(actions.retryBlogEmbeddings).toHaveBeenCalledWith('post-1')
    await user.click(within(postRow).getByRole('button', { name: 'Edit' }))
    expect(screen.getByLabelText('Title')).toHaveValue('Rest and reset')
    await user.click(screen.getByRole('button', { name: 'Save draft' }))
    expect(actions.saveBlogPost).toHaveBeenCalledWith(expect.objectContaining({ id: 'post-1', status: 'draft' }))
  })
})

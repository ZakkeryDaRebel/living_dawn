import { anything, deepEqual, instance, mock, verify, when } from 'ts-mockito'
import type { AdminBlogPost, AdminCoachProfile, AdminDashboardData, BlogPostInput } from '../../src/model/types'
import type { SupabaseService } from '../../src/model/SupabaseService'
import { AdminPresenter } from '../../src/presenter/AdminPresenter'
import type { AdminDashboardView } from '../../src/presenter/AdminPresenter'

const adminAccess = { userId: 'admin-1', coachId: null, isCoach: false, isAdmin: true }
const emptyDashboard: AdminDashboardData = {
  metrics: { registered_customers: 4, registrations_7d: 1, deletions_7d: 0, registrations_month: 2, deletions_month: 1 },
  monthlyRevenue: [], pendingPayments: [], users: [],
}
const coachProfile: AdminCoachProfile = {
  user_id: 'coach-1', full_name: 'Maya Coach', bio: null, credentials: null,
  specialties: [], profile_image_url: null, is_active: true,
}
const blogPost: AdminBlogPost = {
  id: 'post-1', slug: 'gentle-rest', title: 'Gentle Rest', excerpt: null,
  body_markdown: 'A useful paragraph.', cover_image_url: null, published_at: '2030-01-01T00:00:00Z',
  status: 'draft', embedding_status: 'ready', created_at: '2030-01-01T00:00:00Z', updated_at: '2030-01-01T00:00:00Z',
}
const newPost: BlogPostInput = {
  id: null, title: 'Gentle Rest', slug: 'gentle-rest', excerpt: 'A short note.',
  body_markdown: 'A useful paragraph.', cover_image_url: '', status: 'published',
}

describe('AdminPresenter authorization and dashboard', () => {
  it('clears private dashboard state for a visitor who is not an admin', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<AdminDashboardView>()
    when(backend.getManagerAccess()).thenResolve({ userId: null, coachId: null, isCoach: false, isAdmin: false })
    const presenter = new AdminPresenter(instance(view), { create: () => instance(backend) })

    await presenter.load()
    await presenter.loadBlogPosts()
    await presenter.selectCoach('coach-1')
    await presenter.setCoachRole('customer-1', true)

    verify(view.showAdminAccess(false)).once()
    verify(view.showDashboard(deepEqual({
      metrics: { registered_customers: 0, registrations_7d: 0, deletions_7d: 0, registrations_month: 0, deletions_month: 0 },
      monthlyRevenue: [], pendingPayments: [], users: [],
    }))).once()
    verify(backend.getAdminDashboardData()).never()
    verify(backend.setAdminCoachRole(anything(), anything(), anything(), anything())).never()
    verify(view.showLoading(false)).once()
  })

  it('loads admin data, reads coach details, and safely saves normalized coach information', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<AdminDashboardView>()
    when(backend.getManagerAccess()).thenResolve(adminAccess)
    when(backend.getAdminDashboardData()).thenResolve(emptyDashboard)
    when(backend.getAdminCoachProfile('coach-1')).thenResolve(coachProfile)
    when(backend.updateAdminCoachProfile(anything())).thenResolve()
    const presenter = new AdminPresenter(instance(view), { create: () => instance(backend) })

    await presenter.load()
    await presenter.selectCoach('coach-1')
    await presenter.updateCoachProfile({
      userId: 'coach-1', fullName: '  Maya Chen ', bio: '  Rest and movement ',
      credentials: ' NBC-HWC ', specialties: [' yoga ', '', 'movement'], profileImageUrl: 'https://images.test/maya.png',
    })

    verify(view.showAdminAccess(true)).twice()
    verify(view.showDashboard(deepEqual(emptyDashboard))).twice()
    verify(view.showCoachProfile(deepEqual(coachProfile))).twice()
    verify(backend.updateAdminCoachProfile(deepEqual({
      user_id: 'coach-1', full_name: 'Maya Chen', bio: 'Rest and movement', credentials: 'NBC-HWC',
      specialties: ['yoga', 'movement'], profile_image_url: 'https://images.test/maya.png',
    }))).once()
    verify(view.showMessage('Coach information saved.')).once()
  })

  it('rejects invalid coach profile changes before making a backend call', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<AdminDashboardView>()
    when(backend.getManagerAccess()).thenResolve(adminAccess)
    const presenter = new AdminPresenter(instance(view), { create: () => instance(backend) })
    await presenter.load()

    await presenter.updateCoachProfile({
      userId: 'coach-1', fullName: '  ', bio: '', credentials: '', specialties: [], profileImageUrl: '',
    })
    await presenter.updateCoachProfile({
      userId: 'coach-1', fullName: 'Maya', bio: '', credentials: '', specialties: [], profileImageUrl: 'http://insecure.test/photo.png',
    })

    verify(view.showError('Enter the coach’s name before saving.')).once()
    verify(view.showError('Profile photo URLs must use HTTPS.')).once()
    verify(backend.updateAdminCoachProfile(anything())).never()
  })
})

describe('AdminPresenter blog publishing', () => {
  it('loads drafts, publishes Markdown, starts embedding, and refreshes the list', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<AdminDashboardView>()
    when(backend.getManagerAccess()).thenResolve(adminAccess)
    when(backend.getAdminDashboardData()).thenResolve(emptyDashboard)
    when(backend.getAdminBlogPosts()).thenResolve([blogPost])
    when(backend.saveAdminBlogPost(anything())).thenResolve({ id: 'post-1', embeddingError: null })
    const presenter = new AdminPresenter(instance(view), { create: () => instance(backend) })

    await presenter.load()
    await presenter.loadBlogPosts()
    await presenter.saveBlogPost(newPost)

    verify(view.showBlogPosts(deepEqual([blogPost]))).twice()
    verify(backend.saveAdminBlogPost(deepEqual(newPost))).once()
    verify(view.showMessage('Blog post published and its paragraphs embedded.')).once()
    verify(view.showBusy(false)).atLeast(2)
  })

  it('validates empty content, slug format, and non-HTTPS cover image URLs', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<AdminDashboardView>()
    when(backend.getManagerAccess()).thenResolve(adminAccess)
    const presenter = new AdminPresenter(instance(view), { create: () => instance(backend) })
    await presenter.load()

    await presenter.saveBlogPost({ ...newPost, title: ' ', body_markdown: ' ' })
    await presenter.saveBlogPost({ ...newPost, slug: 'Not a slug' })
    await presenter.saveBlogPost({ ...newPost, cover_image_url: 'http://images.test/photo.png' })

    verify(view.showError('Add a title and blog content before saving.')).once()
    verify(view.showError('Use a URL slug with lowercase letters, numbers, and single hyphens.')).once()
    verify(view.showError('Cover image URLs must use HTTPS.')).once()
    verify(backend.saveAdminBlogPost(anything())).never()
  })

  it('keeps the saved post and reports a provider error when embeddings fail', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<AdminDashboardView>()
    when(backend.getManagerAccess()).thenResolve(adminAccess)
    when(backend.getAdminDashboardData()).thenResolve(emptyDashboard)
    when(backend.saveAdminBlogPost(anything())).thenResolve({ id: 'post-1', embeddingError: 'OpenAI unavailable' })
    when(backend.getAdminBlogPosts()).thenResolve([])
    const presenter = new AdminPresenter(instance(view), { create: () => instance(backend) })
    await presenter.load()

    await presenter.saveBlogPost(newPost)

    verify(view.showMessage('Blog post saved, but paragraph embeddings could not be generated. Check the OpenAI secret and retry embeddings.')).once()
    verify(backend.saveAdminBlogPost(anything())).once()
  })

  it('reports embedding retry success and failure', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<AdminDashboardView>()
    when(backend.getManagerAccess()).thenResolve(adminAccess)
    when(backend.getAdminDashboardData()).thenResolve(emptyDashboard)
    when(backend.getAdminBlogPosts()).thenResolve([blogPost])
    when(backend.generateAdminBlogEmbeddings('post-1')).thenResolve(null)
    const presenter = new AdminPresenter(instance(view), { create: () => instance(backend) })
    await presenter.load()

    await presenter.retryBlogEmbeddings('post-1')
    verify(view.showMessage('Paragraph embeddings are up to date.')).once()
    when(backend.generateAdminBlogEmbeddings('post-2')).thenResolve('OpenAI unavailable')
    await presenter.retryBlogEmbeddings('post-2')
    verify(view.showError('OpenAI unavailable')).once()
  })
})

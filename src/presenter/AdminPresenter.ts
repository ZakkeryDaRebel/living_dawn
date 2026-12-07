import { supabaseServiceFactory } from '../model/SupabaseService'
import type { ServicePort } from '../model/Service'
import type { ServiceFactory } from '../model/ServiceFactory'
import type { SupabaseService } from '../model/SupabaseService'
import type { AdminBlogPost, AdminCoachProfile, AdminDashboardData, BlogPostInput, CoachServiceDisposition } from '../model/types'
import { Presenter, type View } from './Presenter'

type AdminBackend = ServicePort<SupabaseService,
  'onAuthStateChange' | 'getManagerAccess' | 'getAdminDashboardData' | 'getAdminCoachProfile' |
  'setAdminCoachRole' | 'updateAdminCoachProfile' | 'getAdminBlogPosts' | 'saveAdminBlogPost' | 'generateAdminBlogEmbeddings'>

export interface AdminDashboardView extends View {
  showAdminAccess(isAdmin: boolean): void
  showLoading(loading: boolean): void
  showDashboard(data: AdminDashboardData): void
  showSelectedUser(userId: string): void
  showCoachProfile(profile: AdminCoachProfile | null): void
  showBusy(busy: boolean): void
  showMessage(message: string): void
  showBlogPosts(posts: AdminBlogPost[]): void
}

export type CoachProfileInput = {
  userId: string
  fullName: string
  bio: string
  credentials: string
  specialties: string[]
  profileImageUrl: string
}

export class AdminPresenter extends Presenter<AdminDashboardView, AdminBackend> {
  private isAdmin = false

  constructor(view: AdminDashboardView, serviceFactory: ServiceFactory<AdminBackend> = supabaseServiceFactory) {
    super(view, serviceFactory)
  }

  initialize(): () => void {
    const unsubscribe = this.service.onAuthStateChange(() => {
      queueMicrotask(() => { void this.load() })
    })
    void this.load()
    return unsubscribe
  }

  async load(): Promise<void> {
    this.view.showLoading(true)
    await this.doFailureReportingOperation(async () => {
      const access = await this.service.getManagerAccess()
      this.isAdmin = access.isAdmin
      this.view.showAdminAccess(this.isAdmin)
      if (!this.isAdmin) {
        this.view.showDashboard({
          metrics: { registered_customers: 0, registrations_7d: 0, deletions_7d: 0, registrations_month: 0, deletions_month: 0 },
          monthlyRevenue: [], pendingPayments: [], users: [],
        })
        this.view.showCoachProfile(null)
        this.view.showSelectedUser('')
        return
      }
      this.view.showDashboard(await this.service.getAdminDashboardData())
    }, () => this.view.showLoading(false), 'the Admin Dashboard')
  }

  async selectCoach(userId: string): Promise<void> {
    if (!this.isAdmin || !userId) return
    this.view.showSelectedUser(userId)
    this.view.showBusy(true)
    await this.doFailureReportingOperation(async () => {
      this.view.showCoachProfile(await this.service.getAdminCoachProfile(userId))
    }, () => this.view.showBusy(false), 'the coach profile')
  }

  async setCoachRole(
    userId: string,
    active: boolean,
    serviceAction: CoachServiceDisposition = 'keep',
    transferTo: string | null = null,
  ): Promise<void> {
    if (!this.isAdmin || !userId) return
    this.view.showBusy(true)
    await this.doFailureReportingOperation(async () => {
      const result = await this.service.setAdminCoachRole(userId, active, serviceAction, transferTo)
      const outcome = active
        ? 'Coach role activated.'
        : serviceAction === 'delete'
          ? `Coach role deactivated. ${result.deleted_services} service${result.deleted_services === 1 ? '' : 's'} deleted; ${result.preserved_services} service${result.preserved_services === 1 ? '' : 's'} preserved because they have booking history.`
          : serviceAction === 'transfer'
            ? `${result.preserved_services} service${result.preserved_services === 1 ? '' : 's'} transferred. Coach role deactivated.`
            : `${result.preserved_services} service${result.preserved_services === 1 ? '' : 's'} set inactive. Coach role deactivated.`
      this.view.showMessage(outcome)
      await this.load()
    }, () => this.view.showBusy(false), 'the coach role')
  }

  async updateCoachProfile(input: CoachProfileInput): Promise<void> {
    if (!this.isAdmin) return
    const fullName = input.fullName.trim()
    const imageUrl = input.profileImageUrl.trim()
    if (!input.userId || !fullName) {
      this.view.showError('Enter the coach’s name before saving.')
      return
    }
    if (imageUrl && !/^https:\/\//i.test(imageUrl)) {
      this.view.showError('Profile photo URLs must use HTTPS.')
      return
    }
    this.view.showBusy(true)
    await this.doFailureReportingOperation(async () => {
      await this.service.updateAdminCoachProfile({
        user_id: input.userId,
        full_name: fullName,
        bio: input.bio.trim() || null,
        credentials: input.credentials.trim() || null,
        specialties: [...new Set(input.specialties.map((item) => item.trim()).filter(Boolean))],
        profile_image_url: imageUrl || null,
      })
      this.view.showMessage('Coach information saved.')
      await this.selectCoach(input.userId)
      await this.load()
    }, () => this.view.showBusy(false), 'the coach profile')
  }

  async loadBlogPosts(): Promise<void> {
    if (!this.isAdmin) return
    this.view.showBusy(true)
    await this.doFailureReportingOperation(async () => {
      this.view.showBlogPosts(await this.service.getAdminBlogPosts())
    }, () => this.view.showBusy(false), 'the blog posts')
  }

  async saveBlogPost(input: BlogPostInput): Promise<void> {
    if (!this.isAdmin) return
    if (!input.title.trim() || !input.body_markdown.trim()) {
      this.view.showError('Add a title and blog content before saving.')
      return
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug)) {
      this.view.showError('Use a URL slug with lowercase letters, numbers, and single hyphens.')
      return
    }
    if (input.cover_image_url.trim() && !/^https:\/\//i.test(input.cover_image_url.trim())) {
      this.view.showError('Cover image URLs must use HTTPS.')
      return
    }
    this.view.showBusy(true)
    await this.doFailureReportingOperation(async () => {
      const result = await this.service.saveAdminBlogPost({
        ...input,
        title: input.title.trim(),
        slug: input.slug.trim(),
        excerpt: input.excerpt.trim(),
        body_markdown: input.body_markdown.trim(),
        cover_image_url: input.cover_image_url.trim(),
      })
      this.view.showMessage(result.embeddingError
        ? 'Blog post saved, but paragraph embeddings could not be generated. Check the OpenAI secret and retry embeddings.'
        : input.status === 'published'
          ? 'Blog post published and its paragraphs embedded.'
          : 'Draft saved and its paragraphs embedded.')
      await this.loadBlogPosts()
    }, () => this.view.showBusy(false), 'the blog post')
  }

  async retryBlogEmbeddings(postId: string): Promise<void> {
    if (!this.isAdmin || !postId) return
    this.view.showBusy(true)
    await this.doFailureReportingOperation(async () => {
      const error = await this.service.generateAdminBlogEmbeddings(postId)
      if (error) throw new Error(error)
      this.view.showMessage('Paragraph embeddings are up to date.')
      await this.loadBlogPosts()
    }, () => this.view.showBusy(false), 'blog paragraph embeddings')
  }
}

export type AdminPresenterFactory = (view: AdminDashboardView) => AdminPresenter

export const defaultAdminPresenterFactory: AdminPresenterFactory = (view) => new AdminPresenter(view)

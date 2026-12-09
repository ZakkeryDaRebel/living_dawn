import { supabaseServiceFactory } from '../model/SupabaseService'
import type { ServicePort } from '../model/Service'
import type { ServiceFactory } from '../model/ServiceFactory'
import type { SupabaseService } from '../model/SupabaseService'
import type { BlogPost, BlogPostPreview, ServiceListing } from '../model/types'
import { Presenter, type View } from './Presenter'

export type InformationBackend = ServicePort<SupabaseService, 'getPublishedPodcasts' | 'getActiveCoaches' | 'getServices' | 'getPublishedBlogPosts' | 'getPublishedBlogPost'> &
  Partial<Pick<SupabaseService, 'getPublishedSiteContent'>>

export type InformationItem = { title: string; description: string; href?: string; label?: string }
export type InformationCoach = {
  id: string
  name: string
  bio: string
  imageUrl?: string
  credentials: string | null
  specialties: string[]
}
export type InformationPageData = { eyebrow: string; title: string; intro: string; items: InformationItem[]; coaches: InformationCoach[]; services: ServiceListing[]; blogPosts: BlogPostPreview[] }

export interface InformationPageView extends View {
  showPage(page: InformationPageData): void
  showBlogPost?(post: BlogPost | null): void
}

const pages: Record<string, InformationPageData> = {
  blog: {
    eyebrow: 'Ideas for the life you’re living', title: 'The Living Dawn journal',
    intro: 'Notes on health, behavior, and small experiments. Wellness is personal, not universal, so take what resonates and make it your own.',
    items: [], coaches: [], services: [], blogPosts: [],
  },
  podcasts: {
    eyebrow: 'Listen, reflect, experiment', title: 'The Living Dawn podcast',
    intro: 'Conversations about health, behavior, and finding more joy in everyday life. Each story offers ideas to consider in a way that fits you.',
    items: [], coaches: [], services: [], blogPosts: [],
  },
  offerings: {
    eyebrow: 'Support that meets you where you are', title: 'Ways to work together',
    intro: 'Wellness is personal, not universal. Explore coach-led movement classes and one-on-one health coaching, then choose a small, practical experiment that fits your goals and everyday life.',
    items: [], blogPosts: [],
    coaches: [], services: [],
  },
  about: {
    eyebrow: '', title: '', intro: '', items: [],
    coaches: [], services: [], blogPosts: [],
  },
}

export class InformationPresenter extends Presenter<InformationPageView, InformationBackend> {
  private readonly pageKey: string

  constructor(
    view: InformationPageView,
    pageKey: string,
    serviceFactory: ServiceFactory<InformationBackend> = supabaseServiceFactory,
  ) {
    super(view, serviceFactory)
    this.pageKey = pageKey
  }

  async load(): Promise<void> {
    const template = pages[this.pageKey] ?? pages.about
    const page = { ...template, items: [...template.items], coaches: [...template.coaches], services: [...template.services], blogPosts: [...template.blogPosts] }
    if (this.pageKey === 'blog') {
      const posts = await this.doFailureReportingOperation(
        () => this.service.getPublishedBlogPosts(), undefined, 'journal posts',
      )
      if (posts) page.blogPosts = posts
    }
    if (this.pageKey === 'offerings') {
      const services = await this.doFailureReportingOperation(
        () => this.service.getServices(), undefined, 'available services',
      )
      if (services) page.services = services
    }
    if (this.pageKey === 'podcasts') {
      const episodes = await this.doFailureReportingOperation(
        () => this.service.getPublishedPodcasts(), undefined, 'podcast episodes',
      )
      if (episodes) page.items = episodes.map((episode) => ({
        title: episode.title,
        description: episode.description ?? 'Listen to the latest from Living Dawn.',
        href: episode.audio_url,
        label: episode.duration_seconds ? `${Math.round(episode.duration_seconds / 60)} min · Listen` : 'Listen to episode',
      }))
    }
    if (this.pageKey === 'about') {
      const [coaches, content] = await Promise.all([
        this.doFailureReportingOperation(() => this.service.getActiveCoaches(), undefined, 'coach profiles'),
        this.service.getPublishedSiteContent
          ? this.doFailureReportingOperation(() => this.service.getPublishedSiteContent!('about'), undefined, 'company information')
          : Promise.resolve(undefined),
      ])
      if (content) {
        const intro = content.find((block) => block.section_key === 'intro')
        if (intro) {
          page.eyebrow = intro.eyebrow ?? ''
          page.title = intro.title
          page.intro = intro.body
        }
        page.items = content.filter((block) => block.section_key === 'company').map((block) => ({
          title: block.title,
          description: block.body,
        }))
      }
      if (coaches) {
        page.coaches = coaches.map((coach) => ({
          id: coach.profile_id,
          name: coach.full_name,
          imageUrl: coach.profile_image_url?.trim() || undefined,
          credentials: coach.credentials,
          specialties: coach.specialties ?? [],
          bio: coach.bio?.trim() || (coach.specialties.length
            ? `With a focus on ${coach.specialties.join(', ')}, ${coach.full_name} enjoys helping clients find steady, realistic ways to support their well-being.`
            : coach.credentials
              ? `${coach.full_name} brings ${coach.credentials} and a thoughtful, practical approach to health coaching.`
              : 'A health coach at Living Dawn who believes small, steady steps can make room for meaningful change.'),
        }))
      }
    }
    this.view.showPage(page)
  }

  async loadBlogPost(slug: string): Promise<void> {
    if (this.pageKey !== 'blog' || !this.view.showBlogPost) return
    const post = await this.doFailureReportingOperation(
      () => this.service.getPublishedBlogPost(slug), undefined, 'journal post',
    )
    if (post !== undefined) this.view.showBlogPost(post)
  }
}

export type InformationPresenterFactory = (view: InformationPageView, pageKey: string) => InformationPresenter

export const defaultInformationPresenterFactory: InformationPresenterFactory = (view, pageKey) =>
  new InformationPresenter(view, pageKey)

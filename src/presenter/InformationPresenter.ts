import { supabaseServiceFactory } from '../model/SupabaseService'
import type { ServicePort } from '../model/Service'
import type { ServiceFactory } from '../model/ServiceFactory'
import type { SupabaseService } from '../model/SupabaseService'
import type { BlogPost, BlogPostPreview, ServiceListing } from '../model/types'
import { Presenter, type View } from './Presenter'

export type InformationBackend = ServicePort<SupabaseService, 'getPublishedPodcasts' | 'getActiveCoaches' | 'getServices' | 'getPublishedBlogPosts' | 'getPublishedBlogPost'>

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
    eyebrow: 'Notes for your everyday', title: 'The Living Dawn journal',
    intro: 'Thoughtful reads on movement, nourishment, rest, and making small changes that last.',
    items: [], coaches: [], services: [], blogPosts: [],
  },
  podcasts: {
    eyebrow: 'Listen in', title: 'The Living Dawn podcast',
    intro: 'Conversations and short reflections for a more grounded, connected approach to health.',
    items: [], coaches: [], services: [], blogPosts: [],
  },
  offerings: {
    eyebrow: 'Find your next step', title: 'Ways to work together',
    intro: 'Every offering is designed to meet you where you are, with practical support and room to grow at your own pace.',
    items: [], blogPosts: [],
    coaches: [], services: [],
  },
  about: {
    eyebrow: 'A little about us', title: 'Wellness with room for real life',
    intro: 'Living Dawn is a health coaching and movement practice rooted in curiosity, compassion, and the belief that small changes can open up new possibilities.',
    items: [
      { title: 'Our approach', description: 'We focus on your strengths and priorities. Together, we find practical next steps that fit the life you have.' },
      { title: 'Our promise', description: 'You deserve support that feels collaborative, inclusive, and grounded in your own definition of health.' },
    ],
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
      const coaches = await this.doFailureReportingOperation(
        () => this.service.getActiveCoaches(), undefined, 'coach profiles',
      )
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

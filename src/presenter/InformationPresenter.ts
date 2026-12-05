import { supabaseServiceFactory } from '../model/SupabaseService'
import type { ServicePort } from '../model/Service'
import type { ServiceFactory } from '../model/ServiceFactory'
import type { SupabaseService } from '../model/SupabaseService'
import { Presenter, type View } from './Presenter'

export type InformationBackend = ServicePort<SupabaseService, 'getPublishedPodcasts' | 'getActiveCoaches'>

export type InformationItem = { title: string; description: string; href?: string; label?: string }
export type InformationCoach = {
  id: string
  name: string
  bio: string
  imageUrl?: string
  credentials: string | null
  specialties: string[]
}
export type InformationPageData = { eyebrow: string; title: string; intro: string; items: InformationItem[]; coaches?: InformationCoach[] }

export interface InformationPageView extends View {
  showPage(page: InformationPageData): void
}

const pages: Record<string, InformationPageData> = {
  blog: {
    eyebrow: 'Notes for your everyday', title: 'The Living Dawn journal',
    intro: 'Thoughtful reads on movement, nourishment, rest, and making small changes that last.',
    items: [],
  },
  podcasts: {
    eyebrow: 'Listen in', title: 'The Living Dawn podcast',
    intro: 'Conversations and short reflections for a more grounded, connected approach to health.',
    items: [],
  },
  offerings: {
    eyebrow: 'Find your next step', title: 'Ways to work together',
    intro: 'Every offering is designed to meet you where you are, with practical support and room to grow at your own pace.',
    items: [
      { title: 'Health coaching', description: 'One-on-one conversations help you name what matters, explore what gets in the way, and build realistic habits around your goals.' },
      { title: 'Yoga classes', description: 'Accessible, welcoming movement classes that help you reconnect with your body, breath, and sense of steadiness.' },
      { title: 'Workshops & gatherings', description: 'Small-group experiences bring people together to learn, practice, and make wellness feel less like something you do alone.' },
    ],
  },
  about: {
    eyebrow: 'A little about us', title: 'Wellness with room for real life',
    intro: 'Living Dawn is a health coaching and movement practice rooted in curiosity, compassion, and the belief that small changes can open up new possibilities.',
    items: [
      { title: 'Our approach', description: 'We focus on your strengths and priorities. Together, we find practical next steps that fit the life you have.' },
      { title: 'Meet your coaches', description: 'Coach details will appear here as profiles are published.' },
      { title: 'Our promise', description: 'You deserve support that feels collaborative, inclusive, and grounded in your own definition of health.' },
    ],
    coaches: [],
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
    const page = { ...template, items: [...template.items] }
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
        const coachItems = coaches.map((coach) => ({
          title: coach.full_name,
          description: [coach.credentials, coach.specialties.length ? `Specialties: ${coach.specialties.join(', ')}` : null, coach.bio]
            .filter(Boolean).join(' · ') || 'Health coach at Living Dawn.',
        }))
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
        page.items = [
          ...page.items.filter((item) => item.title !== 'Meet your coaches'),
          ...(coachItems.length ? coachItems : [{ title: 'Meet your coaches', description: 'Coach profiles will appear here when they are published.' }]),
        ]
      }
    }
    this.view.showPage(page)
  }
}

export type InformationPresenterFactory = (view: InformationPageView, pageKey: string) => InformationPresenter

export const defaultInformationPresenterFactory: InformationPresenterFactory = (view, pageKey) =>
  new InformationPresenter(view, pageKey)

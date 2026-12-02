import { supabaseService } from '../model/SupabaseService'

export type InformationItem = { title: string; description: string; href?: string; label?: string }
export type InformationPageData = { eyebrow: string; title: string; intro: string; items: InformationItem[] }

export interface InformationPageView {
  showPage(page: InformationPageData): void
  showError(message: string): void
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
  },
}

export class InformationPresenter {
  private readonly view: InformationPageView
  private readonly pageKey: string

  constructor(view: InformationPageView, pageKey: string) {
    this.view = view
    this.pageKey = pageKey
  }
  async load(): Promise<void> {
    const page = { ...(pages[this.pageKey] ?? pages.about), items: [...(pages[this.pageKey] ?? pages.about).items] }
    if (this.pageKey === 'podcasts') {
      try {
        const episodes = await supabaseService.getPublishedPodcasts()
        page.items = episodes.map((episode) => ({
          title: episode.title,
          description: episode.description ?? 'Listen to the latest from Living Dawn.',
          href: episode.audio_url,
          label: episode.duration_seconds ? `${Math.round(episode.duration_seconds / 60)} min · Listen` : 'Listen to episode',
        }))
      } catch (error) {
        this.view.showError(error instanceof Error ? error.message : 'Could not load podcast episodes.')
      }
    }
    if (this.pageKey === 'about') {
      try {
        const coaches = await supabaseService.getActiveCoaches()
        const coachItems = coaches.map((coach) => ({
          title: coach.full_name,
          description: [coach.credentials, coach.specialties.length ? `Specialties: ${coach.specialties.join(', ')}` : null, coach.bio]
            .filter(Boolean).join(' · ') || 'Health coach at Living Dawn.',
        }))
        page.items = [
          ...page.items.filter((item) => item.title !== 'Meet your coaches'),
          ...(coachItems.length ? coachItems : [{ title: 'Meet your coaches', description: 'Coach profiles will appear here when they are published.' }]),
        ]
      } catch (error) {
        this.view.showError(error instanceof Error ? error.message : 'Could not load coach profiles.')
      }
    }
    this.view.showPage(page)
  }
}

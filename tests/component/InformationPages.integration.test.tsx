/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { instance, mock, verify, when } from 'ts-mockito'
import { AboutPage, BlogPage, PodcastPage, WhatWeOfferPage } from '../../src/component/InformationPages'
import type { SupabaseService } from '../../src/model/SupabaseService'
import type { BlogPost, BlogPostPreview } from '../../src/model/types'
import { InformationPresenter } from '../../src/presenter/InformationPresenter'
import { serviceFixture } from '../fixtures/serviceFixture'

const aboutContent = [
  { id: 'about-intro', page_key: 'about' as const, content_key: 'about-intro', section_key: 'intro', eyebrow: 'Our name, our approach', accent_text: null, title: 'Wellness is personal, not universal.', body: 'Living Dawn helps people find more joy through personal health experiments.', sort_order: 10 },
  { id: 'about-new-dawn', page_key: 'about' as const, content_key: 'about-new-dawn', section_key: 'company', eyebrow: null, accent_text: null, title: 'A new dawn, carrying what you’ve learned', body: 'A fresh start can come at any age; each next chapter brings new possibilities, and you carry forward the experience you have already gained.', sort_order: 20 },
  { id: 'about-small-changes', page_key: 'about' as const, content_key: 'about-small-changes', section_key: 'company', eyebrow: null, accent_text: null, title: 'A guide for your own experiments', body: 'We offer support, accountability, ideas, knowledge, and a fresh perspective.', sort_order: 30 },
  { id: 'about-ways', page_key: 'about' as const, content_key: 'about-ways-to-grow', section_key: 'company', eyebrow: null, accent_text: null, title: 'Ways to learn and grow', body: 'Our vision includes educational videos, a book, workshops, and worksheets.', sort_order: 40 },
]

describe('public information pages for an anonymous visitor', () => {
  it('renders the journal without asking for signed-in data', async () => {
    const backend = mock<SupabaseService>()
    when(backend.getPublishedBlogPosts()).thenResolve([])
    render(<BlogPage presenterFactory={(view, pageKey) => new InformationPresenter(view, pageKey, { create: () => instance(backend) })} />)

    expect(await screen.findByRole('heading', { name: 'The Living Dawn journal' })).toBeInTheDocument()
    expect(screen.getByText(/Wellness is personal, not universal/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'New reflections are on their way.' })).toBeInTheDocument()
    verify(backend.getPublishedPodcasts()).never()
    verify(backend.getActiveCoaches()).never()
  })

  it('loads published journal cards and opens an individual Markdown article', async () => {
    const user = userEvent.setup()
    const backend = mock<SupabaseService>()
    const posts: BlogPostPreview[] = [{
      id: 'post-1', slug: 'a-soft-start', title: 'A Soft Start', excerpt: 'One small step.',
      cover_image_url: null, published_at: '2030-02-01T00:00:00Z',
    }]
    const article: BlogPost = {
      ...posts[0], body_markdown: '## Begin here\n\nTake one gentle step.',
    }
    when(backend.getPublishedBlogPosts()).thenResolve(posts)
    when(backend.getPublishedBlogPost('a-soft-start')).thenResolve(article)
    window.history.replaceState(null, '', '/#blog')
    render(<BlogPage presenterFactory={(view, pageKey) => new InformationPresenter(view, pageKey, { create: () => instance(backend) })} />)

    expect(await screen.findByRole('heading', { name: 'A Soft Start' })).toBeInTheDocument()
    expect(screen.getByText('One small step.')).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Read article →' }))
    expect(await screen.findByRole('heading', { name: 'Begin here' })).toBeInTheDocument()
    expect(screen.getByText('Take one gentle step.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← Back to the journal' })).toHaveAttribute('href', '#blog')
    verify(backend.getPublishedBlogPost('a-soft-start')).once()
  })

  it('renders published public podcast episodes', async () => {
    const backend = mock<SupabaseService>()
    when(backend.getPublishedPodcasts()).thenResolve([{
      id: 'episode-public', title: 'Rest for real life', description: 'A public episode.',
      audio_url: 'https://example.test/rest.mp3', published_at: '2030-02-01T00:00:00Z', duration_seconds: 600,
    }])
    render(<PodcastPage presenterFactory={(view, pageKey) => new InformationPresenter(view, pageKey, { create: () => instance(backend) })} />)

    expect(await screen.findByRole('heading', { name: 'The Living Dawn podcast' })).toBeInTheDocument()
    expect(screen.getByText(/finding more joy in everyday life/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Rest for real life' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /10 min · Listen/ })).toHaveAttribute('href', 'https://example.test/rest.mp3')
  })

  it('renders available service details and photos on What we offer', async () => {
    const backend = mock<SupabaseService>()
    when(backend.getServices()).thenResolve([{
      ...serviceFixture,
      photos: [
        { path: 'yoga-1/first.png', url: 'https://images.example.test/yoga-1.png' },
        { path: 'yoga-1/second.png', url: 'https://images.example.test/yoga-2.png' },
      ],
    }])
    render(<WhatWeOfferPage presenterFactory={(view, pageKey) => new InformationPresenter(view, pageKey, { create: () => instance(backend) })} />)

    expect(await screen.findByRole('heading', { name: 'Ways to work together' })).toBeInTheDocument()
    expect(screen.getByText(/small, practical experiment that fits your goals/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Slow Flow Yoga' })).toBeInTheDocument()
    expect(screen.getByText('An all-levels class for a grounded start.')).toBeInTheDocument()
    expect(screen.getByText('60 minutes')).toBeInTheDocument()
    expect(screen.getByText('$18.00 / person')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Slow Flow Yoga, photo 1 of 2' })).toHaveAttribute('src', 'https://images.example.test/yoga-1.png')
    fireEvent.click(screen.getByRole('button', { name: 'Next Slow Flow Yoga photo' }))
    expect(screen.getByRole('img', { name: 'Slow Flow Yoga, photo 2 of 2' })).toHaveAttribute('src', 'https://images.example.test/yoga-2.png')
  })

  it('renders public coach profiles on the about page', async () => {
    const backend = mock<SupabaseService>()
    when(backend.getActiveCoaches()).thenResolve([{
      profile_id: 'public-coach', full_name: 'Public Coach', bio: 'Supports sustainable movement.',
      credentials: 'NBC-HWC', specialties: ['movement'],
      profile_image_url: 'https://images.example.test/public-coach.jpg',
    }])
    when(backend.getPublishedSiteContent('about')).thenResolve(aboutContent)
    render(<AboutPage presenterFactory={(view, pageKey) => new InformationPresenter(view, pageKey, { create: () => instance(backend) })} />)

    expect(await screen.findByRole('heading', { name: 'Wellness is personal, not universal.' })).toBeInTheDocument()
    expect(screen.getByText(/more joy through personal health experiments/)).toBeInTheDocument()
    expect(screen.getByText(/each next chapter brings new possibilities/)).toBeInTheDocument()
    expect(screen.getByText('We offer support, accountability, ideas, knowledge, and a fresh perspective.')).toBeInTheDocument()
    expect(screen.getByText('Our vision includes educational videos, a book, workshops, and worksheets.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Public Coach' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Public Coach, health coach' })).toHaveAttribute('src', 'https://images.example.test/public-coach.jpg')
    expect(screen.getByText('Supports sustainable movement.')).toBeInTheDocument()
    expect(screen.getByText('NBC-HWC')).toBeInTheDocument()
    expect(screen.getByText('movement')).toBeInTheDocument()
  })

  it('uses the Living Dawn logo for a coach without a stored portrait', async () => {
    const backend = mock<SupabaseService>()
    when(backend.getActiveCoaches()).thenResolve([{
      profile_id: 'coach-without-photo', full_name: 'Coach Without Photo', bio: null,
      credentials: null, specialties: [], profile_image_url: null,
    }])
    when(backend.getPublishedSiteContent('about')).thenResolve(aboutContent)
    render(<AboutPage presenterFactory={(view, pageKey) => new InformationPresenter(view, pageKey, { create: () => instance(backend) })} />)

    const portrait = await screen.findByRole('img', { name: 'Living Dawn logo, placeholder portrait for Coach Without Photo' })
    expect(portrait).toHaveAttribute('src', '/Living%20Dawn%20Logo.png')
    expect(screen.getByText('A health coach at Living Dawn who believes small, steady steps can make room for meaningful change.')).toBeInTheDocument()
  })
})

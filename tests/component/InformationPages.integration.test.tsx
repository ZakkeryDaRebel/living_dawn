/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react'
import { instance, mock, verify, when } from 'ts-mockito'
import { AboutPage, BlogPage, PodcastPage } from '../../src/component/InformationPages'
import type { SupabaseService } from '../../src/model/SupabaseService'
import { InformationPresenter } from '../../src/presenter/InformationPresenter'

describe('public information pages for an anonymous visitor', () => {
  it('renders the journal without asking for signed-in data', async () => {
    const backend = mock<SupabaseService>()
    render(<BlogPage presenterFactory={(view, pageKey) => new InformationPresenter(view, pageKey, { create: () => instance(backend) })} />)

    expect(await screen.findByRole('heading', { name: 'The Living Dawn journal' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'New writing is on its way.' })).toBeInTheDocument()
    verify(backend.getPublishedPodcasts()).never()
    verify(backend.getActiveCoaches()).never()
  })

  it('renders published public podcast episodes', async () => {
    const backend = mock<SupabaseService>()
    when(backend.getPublishedPodcasts()).thenResolve([{
      id: 'episode-public', title: 'Rest for real life', description: 'A public episode.',
      audio_url: 'https://example.test/rest.mp3', published_at: '2030-02-01T00:00:00Z', duration_seconds: 600,
    }])
    render(<PodcastPage presenterFactory={(view, pageKey) => new InformationPresenter(view, pageKey, { create: () => instance(backend) })} />)

    expect(await screen.findByRole('heading', { name: 'The Living Dawn podcast' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Rest for real life' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /10 min · Listen/ })).toHaveAttribute('href', 'https://example.test/rest.mp3')
  })

  it('renders public coach profiles on the about page', async () => {
    const backend = mock<SupabaseService>()
    when(backend.getActiveCoaches()).thenResolve([{
      profile_id: 'public-coach', full_name: 'Public Coach', bio: 'Supports sustainable movement.',
      credentials: 'NBC-HWC', specialties: ['movement'],
      profile_image_url: 'https://images.example.test/public-coach.jpg',
    }])
    render(<AboutPage presenterFactory={(view, pageKey) => new InformationPresenter(view, pageKey, { create: () => instance(backend) })} />)

    expect(await screen.findByRole('heading', { name: 'Wellness with room for real life' })).toBeInTheDocument()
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
    render(<AboutPage presenterFactory={(view, pageKey) => new InformationPresenter(view, pageKey, { create: () => instance(backend) })} />)

    const portrait = await screen.findByRole('img', { name: 'Living Dawn logo, placeholder portrait for Coach Without Photo' })
    expect(portrait).toHaveAttribute('src', '/Living%20Dawn%20Logo.png')
    expect(screen.getByText('A health coach at Living Dawn who believes small, steady steps can make room for meaningful change.')).toBeInTheDocument()
  })
})

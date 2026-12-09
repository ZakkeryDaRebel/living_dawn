import { anything, capture, deepEqual, instance, mock, verify, when } from 'ts-mockito'
import { AccountPresenter } from '../../src/presenter/AccountPresenter'
import type { AccountPageView } from '../../src/presenter/AccountPresenter'
import { ServicePresenter } from '../../src/presenter/ServicePresenter'
import type { ServicePageView } from '../../src/presenter/ServicePresenter'
import { InformationPresenter } from '../../src/presenter/InformationPresenter'
import type { InformationPageView } from '../../src/presenter/InformationPresenter'
import type { SupabaseService } from '../../src/model/SupabaseService'
import type { AppointmentSlot } from '../../src/model/types'
import { serviceFixture } from '../fixtures/serviceFixture'

describe('ServicePresenter', () => {
  it('loads services and clears the loading state', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<ServicePageView>()
    when(backend.getServices()).thenResolve([serviceFixture])

    await new ServicePresenter(instance(view), { create: () => instance(backend) }).load()

    verify(backend.getServices()).once()
    verify(view.showLoading(true)).once()
    verify(view.showServices(deepEqual([serviceFixture]))).once()
    verify(view.showLoading(false)).once()
  })

  it('loads published homepage copy from the backend', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<ServicePageView>()
    const content = [{
      id: 'home-hero-id', page_key: 'home' as const, content_key: 'home-hero', section_key: 'hero',
      eyebrow: 'A softer place to start', accent_text: 'Wellness is personal,', title: 'not universal',
      body: 'A published homepage introduction.', sort_order: 10,
    }]
    when(backend.getServices()).thenResolve([serviceFixture])
    when(backend.getPublishedSiteContent('home')).thenResolve(content)

    await new ServicePresenter(instance(view), { create: () => instance(backend) }).load()

    verify(backend.getPublishedSiteContent('home')).once()
    verify(view.showHomeContent(deepEqual(content))).once()
  })

  it('uses the operation location for non-Error failures and still runs cleanup', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<ServicePageView>()
    when(backend.getServices()).thenReturn(Promise.reject('unexpected failure'))

    await new ServicePresenter(instance(view), { create: () => instance(backend) }).load()

    verify(view.showError('Could not load the calendar.')).once()
    verify(view.showLoading(false)).once()
  })

  it('reserves a session and reports a useful backend failure', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<ServicePageView>()
    when(backend.reserveSession('session-1', 0, 'cash')).thenReject(new Error('Sign in to book.'))

    await new ServicePresenter(instance(view), { create: () => instance(backend) }).book('session-1')

    verify(backend.reserveSession('session-1', 0, 'cash')).once()
    verify(view.showBookingState('session-1')).once()
    verify(view.showError('Sign in to book.')).once()
    verify(view.showBookingState(null)).once()
  })

  it('reserves a session successfully, confirms it, and refreshes the calendar', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<ServicePageView>()
    when(backend.reserveSession('session-1', 0, 'cash')).thenResolve()
    when(backend.getServices()).thenResolve([serviceFixture])

    await new ServicePresenter(instance(view), { create: () => instance(backend) }).book('session-1')

    verify(backend.reserveSession('session-1', 0, 'cash')).once()
    verify(backend.getServices()).once()
    verify(view.showNotice('Your spot is reserved. Payment can be arranged with your coach.')).once()
    verify(view.showServices(deepEqual([serviceFixture]))).once()
    verify(view.showBookingState(null)).once()
  })

  it('loads public appointment slots and reserves a selected one-on-one time', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<ServicePageView>()
    const slot: AppointmentSlot = {
      local_date: '2030-05-10', starts_at: '2030-05-10T16:00:00.000Z',
      ends_at: '2030-05-10T17:00:00.000Z', time_zone: 'America/Denver',
    }
    when(backend.getPublicAppointmentAvailability('service-1', '2030-05-01', '2030-06-30')).thenResolve([slot])
    when(backend.reserveAppointment('service-1', slot.local_date, slot.starts_at)).thenResolve()
    when(backend.getServices()).thenResolve([serviceFixture])
    const presenter = new ServicePresenter(instance(view), { create: () => instance(backend) })

    await presenter.loadAppointmentAvailability('service-1', '2030-05-01', '2030-06-30', true)
    await presenter.bookAppointment('service-1', slot)

    verify(backend.getPublicAppointmentAvailability('service-1', '2030-05-01', '2030-06-30')).twice()
    verify(backend.reserveAppointment('service-1', slot.local_date, slot.starts_at)).once()
    verify(view.showAppointmentSlots(deepEqual([slot]))).twice()
    verify(view.showAppointmentLoading(true)).once()
    verify(view.showAppointmentLoading(false)).once()
    verify(view.showNotice('Your appointment is reserved. Payment and location can be arranged with your coach.')).once()
    verify(view.showServices(deepEqual([serviceFixture]))).once()
    verify(view.showBookingState('appointment:service-1:2030-05-10T16:00:00.000Z')).once()
    verify(view.showBookingState(null)).once()
  })

  it('reports stale appointment slots and availability loading errors', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<ServicePageView>()
    const slot: AppointmentSlot = {
      local_date: '2030-05-10', starts_at: '2030-05-10T16:00:00.000Z',
      ends_at: '2030-05-10T17:00:00.000Z', time_zone: 'America/Denver',
    }
    when(backend.getPublicAppointmentAvailability('service-1', '2030-05-01', '2030-06-30')).thenReject(new Error('Choose another time.'))
    when(backend.reserveAppointment('service-1', slot.local_date, slot.starts_at)).thenReject(new Error('That appointment time is no longer available.'))
    const presenter = new ServicePresenter(instance(view), { create: () => instance(backend) })

    await presenter.loadAppointmentAvailability('service-1', '2030-05-01', '2030-06-30', true)
    await presenter.bookAppointment('service-1', slot)

    verify(view.showError('Choose another time.')).once()
    verify(view.showError('That appointment time is no longer available.')).once()
    verify(view.showAppointmentLoading(false)).once()
    verify(view.showBookingState(null)).once()
  })

  it('refreshes on realtime and timer events and supports backends without realtime', async () => {
    jest.useFakeTimers()
    const backend = mock<SupabaseService>()
    const view = mock<ServicePageView>()
    let changed: (() => void) | undefined
    const unsubscribe = jest.fn()
    when(backend.onSessionAvailabilityChange(anything())).thenCall((callback: () => void) => {
      changed = callback
      return unsubscribe
    })
    when(backend.getServices()).thenResolve([serviceFixture])
    const presenter = new ServicePresenter(instance(view), { create: () => instance(backend) })
    const stop = presenter.initialize()
    await Promise.resolve()
    changed?.()
    await Promise.resolve()
    jest.advanceTimersByTime(30_000)
    await Promise.resolve()
    stop()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
    verify(backend.getServices()).times(3)
    verify(view.showLoading(true)).once()

    const noRealtime = mock<SupabaseService>()
    const noRealtimeView = mock<ServicePageView>()
    when(noRealtime.getServices()).thenResolve([])
    const stopNoRealtime = new ServicePresenter(instance(noRealtimeView), { create: () => instance(noRealtime) }).initialize()
    stopNoRealtime()
    jest.useRealTimers()
  })
})

describe('InformationPresenter', () => {
  it('maps podcast data into view-ready links', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<InformationPageView>()
    when(backend.getPublishedPodcasts()).thenResolve([{
      id: 'episode-1', title: 'Rest and reset', description: 'Small steps toward rest.',
      audio_url: 'https://example.test/rest.mp3', published_at: '2030-01-01T00:00:00Z', duration_seconds: 1250,
    }, {
      id: 'episode-2', title: 'A short pause', description: null,
      audio_url: 'https://example.test/pause.mp3', published_at: '2030-01-02T00:00:00Z', duration_seconds: null,
    }])

    await new InformationPresenter(instance(view), 'podcasts', { create: () => instance(backend) }).load()

    verify(backend.getPublishedPodcasts()).once()
    verify(view.showPage(deepEqual({
      eyebrow: 'Listen, reflect, experiment', title: 'The Living Dawn podcast',
      intro: 'Conversations about health, behavior, and finding more joy in everyday life. Each story offers ideas to consider in a way that fits you.',
      coaches: [], services: [], blogPosts: [],
      items: [
        { title: 'Rest and reset', description: 'Small steps toward rest.', href: 'https://example.test/rest.mp3', label: '21 min · Listen' },
        { title: 'A short pause', description: 'Listen to the latest from Living Dawn.', href: 'https://example.test/pause.mp3', label: 'Listen to episode' },
      ],
    }))).once()
  })

  it('loads available services for the What we offer page', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<InformationPageView>()
    when(backend.getServices()).thenResolve([serviceFixture])

    await new InformationPresenter(instance(view), 'offerings', { create: () => instance(backend) }).load()

    verify(backend.getServices()).once()
    const [page] = capture(view.showPage).last()
    expect(page.services).toEqual([serviceFixture])
    expect(page.items).toEqual([])
  })

  it('adds published coach profiles to the public about page', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<InformationPageView>()
    when(backend.getActiveCoaches()).thenResolve([{
      profile_id: 'coach-public', full_name: 'Public Coach', bio: 'Movement and rest.',
      credentials: 'NBC-HWC', specialties: ['movement', 'sleep'],
      profile_image_url: 'https://images.example.test/public-coach.jpg',
    }])
    when(backend.getPublishedSiteContent('about')).thenResolve([
      { id: 'intro', page_key: 'about', content_key: 'about-intro', section_key: 'intro', eyebrow: 'Our approach', accent_text: null, title: 'A company story from Supabase', body: 'Published company introduction.', sort_order: 10 },
      { id: 'company-1', page_key: 'about', content_key: 'about-point', section_key: 'company', eyebrow: null, accent_text: null, title: 'Small changes', body: 'Published company detail.', sort_order: 20 },
    ])

    await new InformationPresenter(instance(view), 'about', { create: () => instance(backend) }).load()

    verify(backend.getActiveCoaches()).once()
    verify(view.showPage(anything())).once()
    const [page] = capture(view.showPage).last()
    expect(page.title).toBe('A company story from Supabase')
    expect(page.intro).toBe('Published company introduction.')
    expect(page.items).toEqual([{ title: 'Small changes', description: 'Published company detail.' }])
    expect(page.coaches).toEqual([{
      id: 'coach-public',
      name: 'Public Coach',
      bio: 'Movement and rest.',
      imageUrl: 'https://images.example.test/public-coach.jpg',
      credentials: 'NBC-HWC',
      specialties: ['movement', 'sleep'],
    }])
  })

  it('uses the fallback when profiles have no optional details or no coach rows', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<InformationPageView>()
    when(backend.getActiveCoaches()).thenResolve([{
      profile_id: 'coach-minimal', full_name: 'New Coach', bio: null, credentials: null, specialties: [],
    }])
    when(backend.getPublishedSiteContent('about')).thenResolve([])
    await new InformationPresenter(instance(view), 'about', { create: () => instance(backend) }).load()
    const [withCoach] = capture(view.showPage).last()
    expect(withCoach.coaches).toEqual([{
      id: 'coach-minimal', name: 'New Coach',
      bio: 'A health coach at Living Dawn who believes small, steady steps can make room for meaningful change.',
      imageUrl: undefined, credentials: null, specialties: [],
    }])

    const emptyBackend = mock<SupabaseService>()
    const emptyView = mock<InformationPageView>()
    when(emptyBackend.getActiveCoaches()).thenResolve([])
    when(emptyBackend.getPublishedSiteContent('about')).thenResolve([])
    await new InformationPresenter(instance(emptyView), 'about', { create: () => instance(emptyBackend) }).load()
    const [withoutCoaches] = capture(emptyView.showPage).last()
    expect(withoutCoaches.items).toEqual([])
    expect(withoutCoaches.coaches).toEqual([])
  })

  it('uses the page template when public content is empty or the page key is unknown', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<InformationPageView>()
    when(backend.getPublishedPodcasts()).thenResolve([])
    await new InformationPresenter(instance(view), 'podcasts', { create: () => instance(backend) }).load()
    const [emptyPodcastPage] = capture(view.showPage).last()
    expect(emptyPodcastPage.items).toEqual([])

    const unknownView = mock<InformationPageView>()
    await new InformationPresenter(instance(unknownView), 'unexpected-page', { create: () => instance(backend) }).load()
    const [fallbackPage] = capture(unknownView.showPage).last()
    expect(fallbackPage.title).toBe('')
    expect(fallbackPage.items).toHaveLength(0)
    expect(fallbackPage.coaches).toEqual([])
  })

  it('shows the podcast template and error when the catalog request fails', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<InformationPageView>()
    when(backend.getPublishedPodcasts()).thenReject(new Error('Podcast catalog offline'))
    await new InformationPresenter(instance(view), 'podcasts', { create: () => instance(backend) }).load()
    verify(view.showError('Podcast catalog offline')).once()
    verify(view.showPage(anything())).once()
    const [page] = capture(view.showPage).last()
    expect(page.items).toEqual([])
  })
})

describe('AccountPresenter', () => {
  it('keeps an anonymous visitor signed out and never requests their bookings', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<AccountPageView>()
    when(backend.getCurrentUserEmail()).thenResolve(null)

    await new AccountPresenter(instance(view), { create: () => instance(backend) }).load()

    verify(backend.getCurrentUserEmail()).once()
    verify(backend.getMyBookings()).never()
    verify(view.showEmail(null)).once()
    verify(view.showBookings(deepEqual({ upcoming: [], past: [] }))).once()

    const failedBackend = mock<SupabaseService>()
    const failedView = mock<AccountPageView>()
    when(failedBackend.getCurrentUserEmail()).thenReject(new Error('Auth unavailable'))
    await new AccountPresenter(instance(failedView), { create: () => instance(failedBackend) }).load()
    verify(failedView.showError('Auth unavailable')).once()
  })

  it('reports failed anonymous login, registration, magic-link, reset, and OAuth attempts', async () => {
    const backend = mock<SupabaseService>()
    const view = mock<AccountPageView>()
    when(backend.signIn('visitor@example.test', 'bad-password')).thenReject(new Error('Invalid credentials'))
    when(backend.signUp('Visitor', 'visitor@example.test', 'password123')).thenReject(new Error('Registration unavailable'))
    when(backend.sendMagicLink('visitor@example.test')).thenReject(new Error('Email service unavailable'))
    when(backend.sendPasswordReset('visitor@example.test')).thenReject(new Error('Reset service unavailable'))
    when(backend.signInWithGoogle()).thenReject(new Error('Google is not configured'))
    const presenter = new AccountPresenter(instance(view), { create: () => instance(backend) })

    await presenter.signIn('visitor@example.test', 'bad-password')
    await presenter.signUp('Visitor', 'visitor@example.test', 'password123')
    await presenter.sendMagicLink('visitor@example.test')
    await presenter.sendPasswordReset('visitor@example.test')
    await presenter.signInWithGoogle()

    verify(view.showError('Invalid credentials')).once()
    verify(view.showError('Registration unavailable')).once()
    verify(view.showError('Email service unavailable')).once()
    verify(view.showError('Reset service unavailable')).once()
    verify(view.showError('Google is not configured')).once()
  })
})

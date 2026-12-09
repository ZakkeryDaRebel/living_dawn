import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('https://images.example.test/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="2" height="2" fill="#7895B2"/></svg>' })
  })
  await page.route('**/rest/v1/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/services')) {
      await route.fulfill({ json: [{
        id: 'e2e-yoga', coach_id: 'coach-1', name: 'Slow Flow Yoga',
        short_description: 'A gentle class for a grounded start.', service_type: 'group_class',
        category: 'yoga_movement', base_price_cents: 1800, currency: 'USD', duration_minutes: 60, service_image_paths: [],
      }, {
        id: 'e2e-coaching', coach_id: 'coach-1', name: 'Health Coaching Consultation',
        short_description: 'One-on-one support at a time that works for you.', service_type: 'appointment',
        category: 'health_coaching', base_price_cents: 6500, currency: 'USD', duration_minutes: 60, service_image_paths: [],
      }] })
    } else if (url.pathname.endsWith('/sessions')) {
      const start = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      const end = new Date(start.getTime() + 60 * 60 * 1000)
      await route.fulfill({ json: [{
        id: 'e2e-session', service_id: 'e2e-yoga', starts_at: start.toISOString(), ends_at: end.toISOString(),
        location: 'The Sunroom', capacity: 10, status: 'open',
      }] })
    } else if (url.pathname.endsWith('/public_coaches')) {
      await route.fulfill({ json: [{
        profile_id: 'coach-1', full_name: 'Jordan Reyes', bio: 'Welcoming movement for every season.',
        credentials: 'RYT-500', specialties: ['mobility', 'mindful movement'],
        profile_image_url: 'https://images.example.test/jordan.jpg',
      }] })
    } else if (url.pathname.endsWith('/rpc/get_public_appointment_availability')) {
      const start = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      start.setHours(10, 0, 0, 0)
      const end = new Date(start.getTime() + 60 * 60 * 1000)
      await route.fulfill({ json: [{
        local_date: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`,
        starts_at: start.toISOString(), ends_at: end.toISOString(), time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }] })
    } else if (url.pathname.endsWith('/podcast_episodes')) {
      await route.fulfill({ json: [{
        id: 'episode-1', title: 'A slower morning', description: 'Simple ways to begin gently.',
        audio_url: 'https://audio.example.test/slower-morning.mp3', published_at: '2030-01-01T00:00:00Z', duration_seconds: 900,
      }] })
    } else if (url.pathname.endsWith('/site_content')) {
      const pageKey = url.searchParams.get('page_key')
      await route.fulfill({ json: pageKey === 'eq.home' ? [
        { id: 'home-hero', page_key: 'home', content_key: 'home-hero', section_key: 'hero', eyebrow: 'Make space for your next step', accent_text: 'Wellness is personal,', title: 'not universal', body: 'Explore movement and health coaching, then try a small change that fits the life you want to live.', sort_order: 10 },
        { id: 'home-calendar', page_key: 'home', content_key: 'home-calendar', section_key: 'calendar', eyebrow: 'Start where you are', accent_text: null, title: 'Find a time that feels right.', body: 'Join a movement class or choose one-on-one coaching. Each is a chance to explore a small change at a pace that fits you.', sort_order: 20 },
        { id: 'home-quote', page_key: 'home', content_key: 'home-quote', section_key: 'quote', eyebrow: null, accent_text: null, title: 'A small change can open the door to the bigger changes you want.', body: 'One personal experiment at a time.', sort_order: 30 },
      ] : pageKey === 'eq.about' ? [
        { id: 'about-intro', page_key: 'about', content_key: 'about-intro', section_key: 'intro', eyebrow: 'Our name, our approach', accent_text: null, title: 'Wellness is personal, not universal.', body: 'Living Dawn helps people find more joy through better health, behavior change, and personal experimentation.', sort_order: 10 },
        { id: 'about-new-dawn', page_key: 'about', content_key: 'about-new-dawn', section_key: 'company', eyebrow: null, accent_text: null, title: 'A new dawn, carrying what you’ve learned', body: 'Each next chapter brings new possibilities, and you carry forward the experience you have already gained.', sort_order: 20 },
      ] : [] })
    } else {
      await route.fulfill({ json: [] })
    }
  })
  await page.addInitScript(() => localStorage.clear())
})

test('anonymous visitor can browse the public calendar and cannot see Coach Studio', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Find a time that feels right.' })).toBeVisible()
  await expect(page.locator('.month-calendar')).toHaveCount(2)
  await expect(page.locator('.calendar-session-details strong', { hasText: 'Slow Flow Yoga' })).toBeVisible()
  await expect(page.getByText('The Sunroom')).toBeVisible()
  await expect(page.getByText(/0 of 10 spots booked · 10 available/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Coach Studio' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'My account' })).toBeVisible()
})

test('home and about pages render copy published in Supabase', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Wellness is personal, not universal' })).toBeVisible()
  await page.getByRole('link', { name: 'About' }).click()
  await expect(page.getByRole('heading', { name: 'Wellness is personal, not universal.' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'A new dawn, carrying what you’ve learned' })).toBeVisible()
})

test('anonymous visitor is sent to account sign-in when trying to reserve a session', async ({ page }) => {
  const bookingRpcRequests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/rpc/reserve_booking')) bookingRpcRequests.push(request.url())
  })
  await page.goto('/')
  await page.getByRole('button', { name: /reserve a spot/i }).click()
  await expect(page.getByRole('alert')).toContainText('Sign in or create an account before booking a session.')
  await expect(page.getByRole('alert').getByRole('link', { name: /go to my account/i })).toHaveAttribute('href', '#account')
  expect(bookingRpcRequests).toEqual([])
})

test('one-on-one services stay off the group calendar and show coach availability when selected', async ({ page }) => {
  const appointmentBookingRequests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/rpc/reserve_appointment')) appointmentBookingRequests.push(request.url())
  })

  await page.goto('/')
  await expect(page.getByRole('button', { name: /Health Coaching Consultation/ })).toBeVisible()
  await expect(page.locator('.calendar-session-details strong')).toHaveText('Slow Flow Yoga')
  await page.getByRole('button', { name: /Health Coaching Consultation/ }).click()
  await expect(page.getByLabel('Filter by coach')).toBeVisible()
  const appointmentTime = page.locator('.appointment-slot').first()
  await expect(appointmentTime).toBeVisible()
  await expect(appointmentTime).toContainText('60 minutes')
  await appointmentTime.click()
  await expect(page.getByRole('alert')).toContainText('Sign in or create an account before booking an appointment.')
  expect(appointmentBookingRequests).toEqual([])
})

const publicPages = [
  { hash: '#offerings', heading: 'Ways to work together' },
  { hash: '#about', heading: 'Wellness is personal, not universal.' },
  { hash: '#blog', heading: 'The Living Dawn journal' },
  { hash: '#podcasts', heading: 'The Living Dawn podcast' },
  { hash: '#account', heading: 'My account' },
]

const responsiveViewports = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 },
]

for (const viewport of responsiveViewports) {
  test(`public pages fit and remain usable at ${viewport.name} size`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await page.goto('/#services')

    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Ask Living Dawn' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Find a time that feels right.' })).toBeVisible()
    await expect(page.locator('.hero-art')).toHaveCSS('background-image', /starry_night\.png/)
    await expect(page.locator('.hero-art')).toHaveCSS('background-size', /cover$/)

    for (const { hash, heading } of publicPages) {
      await page.goto(`/${hash}`)
      await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
      await expect(page.getByRole('heading', { name: heading })).toBeVisible()
      const widths = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        main: document.querySelector('main')?.scrollWidth ?? 0,
      }))
      expect(widths.main, `horizontal overflow on ${hash} at ${viewport.name} width`).toBeLessThanOrEqual(widths.viewport + 1)
    }
  })
}

for (const { hash, heading } of publicPages) {
  test(`anonymous visitor can render ${hash}`, async ({ page }) => {
    await page.goto(`/${hash}`)
    await expect(page.getByRole('heading', { name: heading })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Coach Studio' })).toHaveCount(0)
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
  })
}

test('anonymous visitor sees accurate service, coach, and podcast details', async ({ page }) => {
  await page.goto('/#offerings')
  const serviceCard = page.locator('.service-offering-card').filter({ hasText: 'Slow Flow Yoga' })
  await expect(serviceCard).toContainText('A gentle class for a grounded start.')
  await expect(serviceCard).toContainText('60 minutes')
  await expect(serviceCard).toContainText('$18.00 / person')
  await expect(page.locator('.service-offering-card').filter({ hasText: 'Health Coaching Consultation' })).toContainText('$65.00')

  await page.goto('/#about')
  const coachCard = page.locator('.coach-profile-card').filter({ hasText: 'Jordan Reyes' })
  await expect(coachCard).toContainText('Welcoming movement for every season.')
  await expect(coachCard).toContainText('RYT-500')
  await expect(coachCard.getByRole('img')).toHaveAttribute('src', 'https://images.example.test/jordan.jpg')

  await page.goto('/#podcasts')
  const podcastCard = page.locator('.information-card').filter({ hasText: 'A slower morning' })
  await expect(podcastCard).toContainText('Simple ways to begin gently.')
  await expect(podcastCard.getByRole('link', { name: /15 min · Listen/ })).toHaveAttribute('href', 'https://audio.example.test/slower-morning.mp3')
})

test('anonymous visitor receives a grounded website answer with a source citation', async ({ page }) => {
  await page.route('**/functions/v1/ask-living-dawn', async (route) => {
    await route.fulfill({ json: {
      answer: 'The consultation is a one-on-one session [1].',
      sources: [{ title: 'Health Coaching Consultation', url: '/#offerings', type: 'service' }],
      fallback: false,
    } })
  })
  await page.goto('/#services')
  await page.getByRole('button', { name: 'Ask Living Dawn' }).click()
  await expect(page.getByRole('dialog', { name: 'Ask Living Dawn' })).toBeVisible()
  await page.getByLabel('What would you like to know?').fill('What is the consultation?')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByText('The consultation is a one-on-one session [1].')).toBeVisible()
  await expect(page.getByRole('link', { name: /Health Coaching Consultation/ })).toHaveAttribute('href', '/#offerings')
})

test('anonymous account page exposes registration and sign-in options', async ({ page }) => {
  await page.goto('/#account')
  await expect(page.locator('.auth-tab').filter({ hasText: 'Sign in' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Create an account' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Use a magic link' })).toBeVisible()
})

test('anonymous visitor can open registration without submitting it', async ({ page }) => {
  await page.goto('/#account')
  await page.locator('.auth-tab').filter({ hasText: 'Create an account' }).click()
  await expect(page.getByLabel('Your name')).toBeVisible()
  await expect(page.getByLabel('Email address')).toBeVisible()
  await expect(page.getByText('We’ll email you a verification link before your account can sign in.')).toBeVisible()
})

test('anonymous visitor can open password-reset and magic-link forms without sending email', async ({ page }) => {
  await page.goto('/#account')
  await page.getByRole('button', { name: 'Forgot password?' }).click()
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Email me a reset link' })).toBeVisible()
  await page.getByRole('button', { name: 'Back to sign in' }).click()
  await page.getByRole('button', { name: 'Use a magic link' }).click()
  await expect(page.getByRole('heading', { name: 'Sign in with an email link' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Email me a sign-in link' })).toBeVisible()
})

test('direct navigation to Coach Studio remains restricted for an anonymous visitor', async ({ page }) => {
  await page.goto('/#manage')
  await expect(page.getByRole('heading', { name: 'Access restricted' })).toBeVisible()
  await expect(page.getByText('This area is available to assigned coaches and admins.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Coach Studio' })).toHaveCount(0)
})

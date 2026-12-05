import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/services')) {
      await route.fulfill({ json: [{
        id: 'e2e-yoga', coach_id: 'coach-1', name: 'Slow Flow Yoga',
        short_description: 'A gentle class for a grounded start.', service_type: 'group_class',
        category: 'yoga_movement', base_price_cents: 1800, currency: 'USD', duration_minutes: 60, service_image_paths: [],
      }] })
    } else if (url.pathname.endsWith('/sessions')) {
      const start = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      const end = new Date(start.getTime() + 60 * 60 * 1000)
      await route.fulfill({ json: [{
        id: 'e2e-session', service_id: 'e2e-yoga', starts_at: start.toISOString(), ends_at: end.toISOString(),
        location: 'The Sunroom', capacity: 10, status: 'open',
      }] })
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
  await expect(page.getByText('Slow Flow Yoga')).toBeVisible()
  await expect(page.getByText('The Sunroom')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Coach Studio' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'My account' })).toBeVisible()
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

const publicPages = [
  { hash: '#offerings', heading: 'Ways to work together' },
  { hash: '#about', heading: 'Wellness with room for real life' },
  { hash: '#blog', heading: 'The Living Dawn journal' },
  { hash: '#podcasts', heading: 'The Living Dawn podcast' },
  { hash: '#account', heading: 'My account' },
]

for (const { hash, heading } of publicPages) {
  test(`anonymous visitor can render ${hash}`, async ({ page }) => {
    await page.goto(`/${hash}`)
    await expect(page.getByRole('heading', { name: heading })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Coach Studio' })).toHaveCount(0)
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
  })
}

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

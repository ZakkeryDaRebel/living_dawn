import { expect, test, type Page } from '@playwright/test'

const expectedSupabaseUrl = new URL(process.env.SUPABASE_URL!)
const expectedPublishableKey = process.env.SUPABASE_PUBLISHABLE_KEY!
const previewOrigin = new URL(process.env.VERCEL_DEVELOPMENT_URL!).origin
const vercelBypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET!
const customerEmail = process.env.PW_CUSTOMER_EMAIL!
const customerPassword = process.env.PW_CUSTOMER_PASSWORD!
const coachEmail = process.env.PW_COACH_EMAIL!
const coachPassword = process.env.PW_COACH_PASSWORD!
const serviceName = process.env.PW_BOOKING_SERVICE_NAME || 'Slow Flow Yoga'
const bypassConfiguredPages = new WeakSet<Page>()

async function configurePreviewBypass(page: Page) {
  if (bypassConfiguredPages.has(page)) return
  await page.route(`${previewOrigin}/**`, async (route) => {
    await route.continue({
      headers: {
        ...route.request().headers(),
        'x-vercel-protection-bypass': vercelBypassSecret,
        'x-vercel-set-bypass-cookie': 'true',
      },
    })
  })
  bypassConfiguredPages.add(page)
}

async function openVerifiedPreview(page: Page) {
  await configurePreviewBypass(page)
  const serviceRequestPromise = page.waitForRequest((request) => {
    const url = new URL(request.url())
    return url.pathname.endsWith('/rest/v1/services')
  })
  await page.goto('/')
  const request = await serviceRequestPromise
  const requestUrl = new URL(request.url())
  expect(requestUrl.origin, 'the preview must call the development Supabase project').toBe(expectedSupabaseUrl.origin)
  expect(request.headers().apikey, 'the preview must use the development publishable key').toBe(expectedPublishableKey)
}

async function signIn(page: Page, email: string, password: string) {
  await openVerifiedPreview(page)
  await page.goto('/#account')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.locator('.form-submit').click()
  await expect(page.getByRole('heading', { name: email })).toBeVisible()
}

test('customer signs in and sees their saved bookings in My account', async ({ page }) => {
  await signIn(page, customerEmail, customerPassword)

  const bookingRows = page.locator('.booking-row')
  await expect(bookingRows.filter({ hasText: serviceName }).first()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Your bookings' })).toBeVisible()
})

test('customer can reserve a seeded future session and then find it in their account', async ({ page }) => {
  await signIn(page, customerEmail, customerPassword)

  const existingRows = page.locator('.booking-row').filter({ hasText: serviceName })
  await expect(existingRows.first()).toBeVisible()
  const existingCount = await existingRows.count()

  // The development seed provides two yoga sessions and starts Talia with one
  // booking. Select the other highlighted date before reserving it.
  if (existingCount === 1) {
    await openVerifiedPreview(page)
    const availableDates = page.locator('.calendar-day.available')
    await expect(availableDates).toHaveCount(2)
    await availableDates.nth(1).click()
    const sessionRow = page.locator('.calendar-session-row').filter({ hasText: serviceName })
    await expect(sessionRow).toBeVisible()
    await sessionRow.getByRole('button', { name: /reserve a spot/i }).click()
    await expect(page.getByRole('status')).toContainText('Your spot is reserved.')
  }

  await page.goto('/#account')
  await expect(page.locator('.booking-row').filter({ hasText: serviceName })).toHaveCount(
    existingCount === 1 ? 2 : existingCount,
  )
})

test('customer can sign out and returns to the signed-out account form', async ({ page }) => {
  await signIn(page, customerEmail, customerPassword)
  await page.getByRole('button', { name: 'Sign out' }).click()

  await expect(page.locator('.auth-tabs')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Create an account' })).toBeVisible()
  await expect(page.getByRole('heading', { name: customerEmail })).toHaveCount(0)
})

test('coach can access Coach Studio while unpublished services stay hidden from visitors', async ({ page, browser }) => {
  await signIn(page, coachEmail, coachPassword)
  await page.goto('/#manage')
  await expect(page.getByRole('heading', { name: 'Coach Studio' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Restorative Breathwork' })).toHaveCount(0)
  await expect(page.getByText('Restorative Breathwork', { exact: true })).toBeVisible()

  const anonymousContext = await browser.newContext()
  try {
    const anonymousPage = await anonymousContext.newPage()
    await openVerifiedPreview(anonymousPage)
    await expect(anonymousPage.getByText(serviceName, { exact: true })).toBeVisible()
    await expect(anonymousPage.getByText('Restorative Breathwork', { exact: true })).toHaveCount(0)
    await anonymousPage.goto('/#offerings')
    await expect(anonymousPage.getByRole('heading', { name: serviceName })).toBeVisible()
    await expect(anonymousPage.getByRole('heading', { name: 'Restorative Breathwork' })).toHaveCount(0)
  } finally {
    await anonymousContext.close()
  }
})

test('registration submits on the development project and shows the verification notice', async ({ page }) => {
  test.skip(process.env.PW_ENABLE_SIGNUP_TEST !== '1', 'Enable only when you want to send a verification email to the configured test inbox.')
  const emailBase = process.env.PW_SIGNUP_EMAIL_BASE
  const password = process.env.PW_SIGNUP_PASSWORD
  test.skip(!emailBase || !password, 'Set PW_SIGNUP_EMAIL_BASE and PW_SIGNUP_PASSWORD for the opt-in registration test.')

  const [localPart, domain] = emailBase!.split('@')
  const uniqueEmail = `${localPart}+pw-${Date.now()}@${domain}`

  await openVerifiedPreview(page)
  await page.goto('/#account')
  await page.locator('.auth-tab').filter({ hasText: 'Create an account' }).click()
  await page.getByLabel('Your name').fill('Preview Signup Tester')
  await page.getByLabel('Email address').fill(uniqueEmail)
  await page.getByLabel('Password').fill(password!)
  await page.locator('.form-submit').click()
  await expect(page.getByRole('status')).toContainText('Check your email for a verification link.')
})

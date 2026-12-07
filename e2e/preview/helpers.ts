import { expect, type Page } from '@playwright/test'

const expectedSupabaseUrl = new URL(process.env.SUPABASE_URL!)
const expectedPublishableKey = process.env.SUPABASE_PUBLISHABLE_KEY!
const previewOrigin = new URL(process.env.VERCEL_DEVELOPMENT_URL!).origin
const vercelBypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET!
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

export async function openVerifiedPreview(page: Page) {
  await configurePreviewBypass(page)
  const serviceRequestPromise = page.waitForRequest((request) => new URL(request.url()).pathname.endsWith('/rest/v1/services'))
  await page.goto('/')
  const request = await serviceRequestPromise
  const requestUrl = new URL(request.url())
  expect(requestUrl.origin, 'the Preview must call the development Supabase project').toBe(expectedSupabaseUrl.origin)
  expect(request.headers().apikey, 'the Preview must use the development Supabase publishable key').toBe(expectedPublishableKey)
}

export async function signInPreview(page: Page, email: string, password: string) {
  await openVerifiedPreview(page)
  await page.goto('/#account')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.locator('.form-submit').click()
  await expect(page.getByRole('heading', { name: new RegExp('Welcome,') })).toBeVisible()
}

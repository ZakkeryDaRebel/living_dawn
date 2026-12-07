import { expect, test, type Browser } from '@playwright/test'
import { signInPreview } from './helpers'

const customerEmail = process.env.PW_CUSTOMER_EMAIL!
const customerPassword = process.env.PW_CUSTOMER_PASSWORD!
const coachEmail = process.env.PW_COACH_EMAIL!
const coachPassword = process.env.PW_COACH_PASSWORD!

async function coachPage(browser: Browser) {
  const context = await browser.newContext()
  const page = await context.newPage()
  await signInPreview(page, coachEmail, coachPassword)
  await page.goto('/#manage')
  await expect(page.getByRole('heading', { name: 'Coach Studio' })).toBeVisible()
  return { context, page }
}

test('customer profile and preferences persist, booking appears in coach roster, then cancellation persists', async ({ page, browser }) => {
  await signInPreview(page, customerEmail, customerPassword)

  const nameInput = page.getByLabel('Full name')
  const phoneInput = page.getByLabel('Phone number')
  const originalName = await nameInput.inputValue()
  const originalPhone = await phoneInput.inputValue()
  const notifications = page.getByLabel('Email notifications about my bookings')
  const emailList = page.getByLabel('Join the Living Dawn email list')
  const originalNotifications = await notifications.isChecked()
  const originalEmailList = await emailList.isChecked()
  const testName = `${originalName} Test ${Date.now()}`
  const testPhone = '303-555-0168'

  try {
    await nameInput.fill(testName)
    await phoneInput.fill(testPhone)
    if (!originalNotifications) await notifications.check()
    if (!originalEmailList) await emailList.check()
    await page.getByRole('button', { name: 'Save account details' }).click()
    await expect(page.getByRole('status')).toContainText('Your account details and preferences have been saved.')

    await page.reload()
    await page.goto('/#account')
    await expect(page.getByRole('heading', { name: `Welcome, ${testName}` })).toBeVisible()
    await expect(page.getByLabel('Full name')).toHaveValue(testName)
    await expect(page.getByLabel('Phone number')).toHaveValue(testPhone)
    await expect(notifications).toBeChecked()
    await expect(emailList).toBeChecked()

    // A prior interrupted run may have left this seeded customer's active
    // booking behind. Cancel it first so the unique active-booking rule lets
    // this test make a fresh reservation.
    const oldWorkshopBooking = page.locator('.booking-row').filter({ hasText: 'Mindful Movement Workshop' })
    if (await oldWorkshopBooking.count()) {
      await oldWorkshopBooking.getByRole('button', { name: 'Cancel booking' }).click()
      await expect(page.locator('.booking-row').filter({ hasText: 'Mindful Movement Workshop' })).toHaveCount(0)
    }
    await page.goto('/#services')
    await page.getByLabel('Filter by service').selectOption({ label: 'Mindful Movement Workshop' })
    const availableDate = page.locator('.calendar-day.available').first()
    await expect(availableDate).toBeVisible()
    await availableDate.click()
    const workshop = page.locator('.calendar-session-row').filter({ hasText: 'Mindful Movement Workshop' })
    await expect(workshop).toBeVisible()
    await expect(workshop).toContainText('Community Studio')
    await workshop.getByRole('button', { name: 'Reserve a spot' }).click()
    await expect(page.getByRole('status')).toContainText('Your spot is reserved.')

    const { context, page: coach } = await coachPage(browser)
    try {
      await coach.getByRole('button', { name: 'Bookings' }).click()
      const bookingPicker = coach.getByRole('combobox', { name: 'Choose session bookings' })
      const workshopOption = bookingPicker.locator('option').filter({ hasText: 'Mindful Movement Workshop' }).first()
      const sessionId = await workshopOption.getAttribute('value')
      expect(sessionId).toBeTruthy()
      await bookingPicker.selectOption(sessionId!)
      await expect(coach.getByText(testName, { exact: true })).toBeVisible()
      await expect(coach.getByRole('link', { name: customerEmail })).toHaveAttribute('href', `mailto:${customerEmail}`)
      await expect(coach.getByRole('link', { name: testPhone })).toHaveAttribute('href', `tel:${testPhone}`)
      await expect(coach.getByText('Priya Shah', { exact: true })).toBeVisible()
    } finally {
      await context.close()
    }

    await page.goto('/#account')
    const workshopBooking = page.locator('.booking-row').filter({ hasText: 'Mindful Movement Workshop' })
    await expect(workshopBooking).toBeVisible()
    await workshopBooking.getByRole('button', { name: 'Cancel booking' }).click()
    await expect(page.getByRole('status')).toContainText('Your booking has been cancelled.')
    await expect(page.locator('.booking-row').filter({ hasText: 'Mindful Movement Workshop' })).toHaveCount(0)
    await page.reload()
    await page.goto('/#account')
    await expect(page.locator('.booking-row').filter({ hasText: 'Mindful Movement Workshop' })).toHaveCount(0)
  } finally {
    await page.goto('/#account')
    const remainingWorkshopBooking = page.locator('.booking-row').filter({ hasText: 'Mindful Movement Workshop' })
    if (await remainingWorkshopBooking.count()) {
      await remainingWorkshopBooking.getByRole('button', { name: 'Cancel booking' }).click()
      await expect(page.locator('.booking-row').filter({ hasText: 'Mindful Movement Workshop' })).toHaveCount(0)
    }
    if (await page.getByLabel('Full name').count()) {
      await page.getByLabel('Full name').fill(originalName)
      await page.getByLabel('Phone number').fill(originalPhone)
      if (originalNotifications) await notifications.check()
      else await notifications.uncheck()
      if (originalEmailList) await emailList.check()
      else await emailList.uncheck()
      await page.getByRole('button', { name: 'Save account details' }).click()
      await expect(page.getByRole('status')).toContainText('Your account details and preferences have been saved.')
    }
  }
})

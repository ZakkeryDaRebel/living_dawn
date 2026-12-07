import { expect, test, type Page } from '@playwright/test'
import { signInPreview } from './helpers'

const coachEmail = process.env.PW_COACH_EMAIL!
const coachPassword = process.env.PW_COACH_PASSWORD!

function localDateTime(daysFromNow: number, hour: number) {
  const date = new Date()
  date.setDate(date.getDate() + daysFromNow)
  date.setHours(hour, 0, 0, 0)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}T${String(date.getHours()).padStart(2, '0')}:00`
}

function dateOnly(daysFromNow: number) {
  return localDateTime(daysFromNow, 0).slice(0, 10)
}

async function openCoachStudio(page: Page) {
  await signInPreview(page, coachEmail, coachPassword)
  await page.goto('/#manage')
  await expect(page.getByRole('heading', { name: 'Coach Studio' })).toBeVisible()
  await expect(page.locator('.manager-list-item').filter({ hasText: 'Mindful Movement Workshop' })).toBeVisible()
}

test('coach creates and edits a service and session, manages weekly hours, and requests a day off', async ({ page }) => {
  await openCoachStudio(page)
  const suffix = Date.now()
  const serviceName = `Preview Wellness ${suffix}`
  const editedDescription = `Updated by Playwright ${suffix}`
  const start = localDateTime(180 + (suffix % 90), 18)
  const end = localDateTime(180 + (suffix % 90), 19)
  const newHoursFrom = dateOnly(100)
  const dayOff = dateOnly(120)

  await page.getByRole('button', { name: '＋ New service' }).click()
  await page.getByLabel('Service name').fill(serviceName)
  await page.getByLabel('Short description').fill('Created by the development Preview test.')
  await page.getByLabel('Price (USD)').fill('27.50')
  await page.getByLabel('Duration (minutes)').fill('60')
  await page.getByLabel('List on What we offer and the public calendar').check()
  await expect(page.getByLabel('Service name')).toHaveValue(serviceName)
  await page.getByRole('button', { name: 'Create service' }).click()
  await expect(page.getByRole('status')).toContainText('Service created.')
  const serviceRow = page.locator('.manager-list-item').filter({ hasText: serviceName })
  await expect(serviceRow).toBeVisible()

  await serviceRow.click()
  await page.getByLabel('Short description').fill(editedDescription)
  await page.getByLabel('Category').selectOption('yoga_movement')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('status')).toContainText('Service updated.')

  await page.getByRole('button', { name: 'Sessions' }).click()
  const createSession = page.locator('.manager-two-panels .manager-form').first()
  await createSession.getByLabel('Service').selectOption({ label: serviceName })
  await createSession.getByLabel('Starts').fill(start)
  await createSession.getByLabel('Ends').fill(end)
  await createSession.getByLabel('Location').fill('Preview Garden Studio')
  await createSession.getByLabel('Capacity').fill('6')
  await createSession.getByRole('button', { name: 'Add session' }).click()
  const sessionRow = page.locator('.managed-session').filter({ hasText: serviceName })
  await expect(sessionRow).toBeVisible()
  await sessionRow.getByLabel('Location').fill('Updated Preview Studio')
  await sessionRow.getByLabel('Capacity').fill('5')
  await sessionRow.getByRole('button', { name: 'Save session' }).click()
  await expect(page.getByRole('status')).toContainText('Session updated.')

  await page.getByRole('button', { name: 'Work hours & time off' }).click()
  const weeklyRow = page.locator('.weekly-hours-row').first()
  const original = {
    day: await weeklyRow.getByLabel('Day').inputValue(),
    zone: await weeklyRow.getByLabel('Time zone').inputValue(),
    start: await weeklyRow.getByLabel('Start').inputValue(),
    end: await weeklyRow.getByLabel('End').inputValue(),
    from: await weeklyRow.getByLabel('From').inputValue(),
    until: await weeklyRow.getByLabel('Until').inputValue(),
  }
  await weeklyRow.getByLabel('Start').fill('09:15')
  await weeklyRow.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('status')).toContainText('Weekly hours updated.')
  await weeklyRow.getByLabel('Start').fill(original.start)
  await weeklyRow.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('status')).toContainText('Weekly hours updated.')

  const addHours = page.locator('.hours-layout .manager-form').first()
  await addHours.getByLabel('Day of week').selectOption('6')
  await addHours.getByLabel('Start time').fill('10:00')
  await addHours.getByLabel('End time').fill('12:00')
  await addHours.getByLabel('Effective from').fill(newHoursFrom)
  await addHours.getByRole('button', { name: 'Add weekly hours' }).click()
  await expect(page.getByRole('status')).toContainText('Weekly hours added.')
  const addedHours = page.locator('.weekly-hours-row').filter({ has: page.locator(`input[value="${newHoursFrom}"]`) })
  await expect(addedHours).toBeVisible()
  await addedHours.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('status')).toContainText('Weekly hours removed.')
  await expect(addedHours).toHaveCount(0)

  const overrideForm = page.locator('.override-form')
  await overrideForm.getByLabel('Change type').selectOption('day_off')
  await overrideForm.getByLabel('From date').fill(dayOff)
  await overrideForm.getByLabel('Through date').fill(dayOff)
  await overrideForm.getByRole('button', { name: 'Save calendar change' }).click()
  await expect(page.getByRole('status')).toContainText('Calendar changes saved.')
  const dayOffRow = page.locator('.override-row').filter({ hasText: new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${dayOff}T00:00:00Z`)) })
  await expect(dayOffRow).toContainText('day off')
  await dayOffRow.getByRole('button', { name: 'Remove' }).click()
  await expect(page.getByRole('status')).toContainText('Calendar change removed.')
  await expect(dayOffRow).toHaveCount(0)

  // Leave the development project tidy after proving session editing.
  await page.getByRole('button', { name: 'Sessions' }).click()
  const createdSession = page.locator('.managed-session').filter({ hasText: serviceName })
  await createdSession.getByLabel('Status').selectOption('cancelled')
  await createdSession.getByRole('button', { name: 'Save session' }).click()
  await expect(page.getByRole('status')).toContainText('Session updated.')
  await page.getByRole('button', { name: 'Services' }).click()
  await page.locator('.manager-list-item').filter({ hasText: serviceName }).click()
  await page.getByLabel('List on What we offer and the public calendar').uncheck()
  await page.getByLabel('Active and available for booking').uncheck()
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('status')).toContainText('Service updated.')
})

import { defineConfig, devices } from '@playwright/test'

function required(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`Set ${name} to run development Preview tests.`)
  return value
}

const previewUrl = new URL(required('PW_PREVIEW_URL'))
const productionUrl = new URL(required('PW_PRODUCTION_URL'))
const devProjectRef = required('PW_DEV_SUPABASE_REF')
const productionProjectRef = required('PW_PRODUCTION_SUPABASE_REF')
required('PW_CUSTOMER_EMAIL')
required('PW_CUSTOMER_PASSWORD')
required('PW_COACH_EMAIL')
required('PW_COACH_PASSWORD')

if (previewUrl.protocol !== 'https:') {
  throw new Error('PW_PREVIEW_URL must be the HTTPS Vercel branch URL.')
}
if (previewUrl.hostname === productionUrl.hostname) {
  throw new Error('PW_PREVIEW_URL must not be the production site URL.')
}
if (devProjectRef === productionProjectRef) {
  throw new Error('Development and production Supabase project refs must be different.')
}
if (!/^[a-z0-9-]+$/.test(devProjectRef) || !/^[a-z0-9-]+$/.test(productionProjectRef)) {
  throw new Error('Supabase project refs may contain only lowercase letters, numbers, and hyphens.')
}

// Authenticated E2E specs point to a deployed Preview only. No local web server
// fallback is configured, so missing/incorrect target settings fail closed.
export default defineConfig({
  testDir: './e2e/preview',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: previewUrl.origin,
    ...devices['Desktop Chrome'],
  },
})

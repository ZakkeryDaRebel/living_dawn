import { defineConfig, devices } from '@playwright/test'
import publicConfig from './config.public.json' with { type: 'json' }
import { existsSync, readFileSync } from 'node:fs'

type PreviewTestCredentials = Partial<Record<
  'PW_CUSTOMER_EMAIL' | 'PW_CUSTOMER_PASSWORD' | 'PW_COACH_EMAIL' | 'PW_COACH_PASSWORD' |
  'PW_SECOND_CUSTOMER_EMAIL' | 'PW_SECOND_CUSTOMER_PASSWORD' | 'PW_CUSTOMER_2_EMAIL' | 'PW_CUSTOMER_2_PASSWORD' |
  'PW_ADMIN_EMAIL' | 'PW_ADMIN_PASSWORD' |
  'VERCEL_AUTOMATION_BYPASS_SECRET',
  string
>>

const testCredentialsPath = new URL('./config.dev.tests.json', import.meta.url)
const testCredentials: PreviewTestCredentials = existsSync(testCredentialsPath)
  ? JSON.parse(readFileSync(testCredentialsPath, 'utf8')) as PreviewTestCredentials
  : {}

function configureCredential(name: keyof PreviewTestCredentials, fallback?: string): string {
  const value = process.env[name]?.trim() || testCredentials[name]?.trim() || fallback
  if (!value) throw new Error(`Set ${name} to run development Preview tests. Keep test credentials out of config.public.json.`)
  process.env[name] = value
  return value
}

function configureOptionalCredential(name: keyof PreviewTestCredentials, aliases: Array<keyof PreviewTestCredentials> = []): void {
  const value = process.env[name]?.trim()
    || testCredentials[name]?.trim()
    || aliases.map((alias) => process.env[alias]?.trim() || testCredentials[alias]?.trim()).find(Boolean)
  if (value) process.env[name] = value
}

const previewUrl = new URL(publicConfig.VERCEL_DEVELOPMENT_URL)
const supabaseUrl = new URL(publicConfig.SUPABASE_DEV_URL)
const publishableKey = publicConfig.SUPABASE_DEV_PUBLISHABLE_KEY.trim()

if (previewUrl.protocol !== 'https:') {
  throw new Error('VERCEL_DEVELOPMENT_URL must be an HTTPS Vercel development branch URL.')
}
if (!previewUrl.hostname.endsWith('.vercel.app') || !previewUrl.hostname.includes('-git-development-')) {
  throw new Error('VERCEL_DEVELOPMENT_URL must point to the development branch deployment, not production.')
}
if (!publishableKey) {
  throw new Error('SUPABASE_DEV_PUBLISHABLE_KEY is missing from config.public.json.')
}

// These values are the expected Preview backend settings. The browser tests
// verify that the deployed Vercel bundle actually sends requests with them.
process.env.SUPABASE_URL = supabaseUrl.origin
process.env.SUPABASE_PUBLISHABLE_KEY = publishableKey
process.env.VERCEL_DEVELOPMENT_URL = previewUrl.origin
configureCredential('PW_CUSTOMER_EMAIL', 'customer.talia@livingdawn.test')
configureCredential('PW_CUSTOMER_PASSWORD')
configureCredential('PW_COACH_EMAIL', 'coach.jordan@livingdawn.test')
configureCredential('PW_COACH_PASSWORD')
configureOptionalCredential('PW_SECOND_CUSTOMER_EMAIL', ['PW_CUSTOMER_2_EMAIL'])
configureOptionalCredential('PW_SECOND_CUSTOMER_PASSWORD', ['PW_CUSTOMER_2_PASSWORD'])
configureOptionalCredential('PW_ADMIN_EMAIL')
configureOptionalCredential('PW_ADMIN_PASSWORD')
configureCredential('VERCEL_AUTOMATION_BYPASS_SECRET')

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

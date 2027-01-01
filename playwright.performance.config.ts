import { defineConfig } from '@playwright/test'
import base from './playwright.config'
import { requireTestDatabase } from './tests/performance/database'

requireTestDatabase(process.env.DATABASE_URI, process.env.DATABASE_URI_TEST)
if (!process.env.PLAYWRIGHT_STANDALONE_DIR) throw new Error('Build a standalone release first')

export default defineConfig({
  ...base,
  testDir: './tests/performance',
  outputDir: './test-results/performance',
  timeout: 240_000,
  retries: 0,
  workers: 1,
  reporter: 'line',
})

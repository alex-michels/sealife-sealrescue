import { defineConfig } from '@playwright/test'
import base from './playwright.config'

export default defineConfig(base, {
  testDir: './tests/search',
  outputDir: 'test-results/search',
  reporter: 'line',
  workers: 1,
  retries: 0,
})

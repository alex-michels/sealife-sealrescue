import { defineConfig } from '@playwright/test'
import base from './playwright.config'

const { DATABASE_URI, DATABASE_URI_TEST, PLAYWRIGHT_STANDALONE_DIR } = process.env
if (!PLAYWRIGHT_STANDALONE_DIR) throw new Error('QA-27 requires the standalone release')
if (!DATABASE_URI || DATABASE_URI !== DATABASE_URI_TEST || !URL.canParse(DATABASE_URI))
  throw new Error('QA-27 requires matching DATABASE_URI and DATABASE_URI_TEST')

const db = new URL(DATABASE_URI)
if (
  !['postgres:', 'postgresql:'].includes(db.protocol) ||
  !['localhost', '127.0.0.1', '[::1]'].includes(db.hostname) ||
  !/^\/[a-z0-9_]+_test$/.test(db.pathname) ||
  db.search ||
  db.hash
)
  throw new Error('QA-27 requires an isolated local PostGIS database ending in _test')

export default defineConfig({
  ...base,
  testDir: './tests/visual',
  outputDir: './test-results/visual',
  // The client may run on Windows. The browser and the reference images are always Linux.
  snapshotPathTemplate: '{testDir}/baselines/{arg}{ext}',
  updateSnapshots: 'none',
  timeout: 90_000,
  retries: 0,
  workers: 1,
  reporter: 'line',
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  use: {
    ...base.use,
    locale: 'en-US',
    timezoneId: 'UTC',
    colorScheme: 'light',
    reducedMotion: 'reduce',
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
  },
  expect: {
    timeout: 15_000,
    toHaveScreenshot: {
      animations: 'disabled',
      caret: 'hide',
      scale: 'css',
      maxDiffPixels: 0,
      threshold: 0.1,
    },
  },
})

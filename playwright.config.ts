import { defineConfig, devices } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

/**
 * Read environment variables from file.
 * https://github.com/motdotla/dotenv
 */
import 'dotenv/config'

/**
 * See https://playwright.dev/docs/test-configuration.
 */
const standaloneDir = process.env.PLAYWRIGHT_STANDALONE_DIR
// Mock the external provider only in the Playwright server process. No test bypass in the app.
const turnstileMock = pathToFileURL(resolve('tests/helpers/turnstile.mjs')).href
const productionTest = Boolean(standaloneDir || process.env.CI)

export default defineConfig({
  testDir: './tests/e2e',
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* Карантин флаки (QA-12): тест с tag '@quarantine' не гоняется в CI (не блокирует мерж),
     но продолжает бегать локально. Чинить или удалять в течение недели — политика в
     docs/local-development.md § Тесты. */
  grepInvert: process.env.CI ? /@quarantine/ : undefined,
  /* Opt out of parallel tests on CI. */
  workers: process.env.CI ? 1 : undefined,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: process.env.CI ? [['html', { open: 'never' }], ['github']] : 'html',
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('/')`. */
    // baseURL: 'http://localhost:3000',

    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      // Без channel: headless-прогон использует chromium headless shell (дефолт Playwright) —
      // легче в CI и не зависит от полного Chrome for Testing (QA-09).
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    // CI проверяет тот же артефакт, который уходит на VPS. Локально доступен и next start.
    command: standaloneDir
      ? 'node server.js'
      : process.env.CI
        ? 'node node_modules/next/dist/bin/next start'
        : 'npm run dev',
    env: {
      PLAYWRIGHT_STYLEGUIDE: '1',
      // QA-29. Limit waits only in the dedicated test server, never in the app config.
      ...(productionTest &&
        process.env.DATABASE_URI_TEST &&
        process.env.DATABASE_URI_TEST === process.env.DATABASE_URI && {
          PGOPTIONS: '-c lock_timeout=8000',
        }),
      TURNSTILE_SITE_KEY: productionTest ? 'playwright-site' : '',
      TURNSTILE_SECRET_KEY: productionTest ? 'playwright-secret' : '',
      ...(productionTest && { NODE_OPTIONS: `--no-deprecation --import=${turnstileMock}` }),
      ...(standaloneDir && { HOSTNAME: '::', PORT: '3000' }),
    },
    ...(standaloneDir && {
      cwd: standaloneDir,
      // Ubuntu's localhost resolves to both ::1 and 127.0.0.1. Match next start's dual-stack listener.
      // The test runner's tsx loader is a dev dependency outside the release.
      stdout: 'pipe',
      stderr: 'pipe',
    }),
    reuseExistingServer: !standaloneDir && !process.env.CI,
    url: standaloneDir ? 'http://127.0.0.1:3000/en' : 'http://localhost:3000',
    // Холодный старт dev-сервера (первый компайл) занимает ~90 с — дефолтных 60 с мало.
    timeout: 180_000,
  },
})

import { defineConfig, devices } from '@playwright/test'

/**
 * Read environment variables from file.
 * https://github.com/motdotla/dotenv
 */
import 'dotenv/config'

/**
 * See https://playwright.dev/docs/test-configuration.
 */
const standaloneDir = process.env.PLAYWRIGHT_STANDALONE_DIR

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
    command: standaloneDir ? 'node server.js' : process.env.CI ? 'npm run start' : 'npm run dev',
    ...(standaloneDir && {
      cwd: standaloneDir,
      // Ubuntu's localhost resolves to both ::1 and 127.0.0.1. Match next start's dual-stack listener.
      // The test runner's tsx loader is a dev dependency outside the release.
      env: { HOSTNAME: '::', PORT: '3000', NODE_OPTIONS: '--no-deprecation' },
      stdout: 'pipe',
      stderr: 'pipe',
    }),
    reuseExistingServer: !standaloneDir && !process.env.CI,
    url: standaloneDir ? 'http://127.0.0.1:3000/en' : 'http://localhost:3000',
    // Холодный старт dev-сервера (первый компайл) занимает ~90 с — дефолтных 60 с мало.
    timeout: 180_000,
  },
})

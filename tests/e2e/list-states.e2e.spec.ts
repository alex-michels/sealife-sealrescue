import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { getPayload, type Payload } from 'payload'
import { t } from '@/i18n/ui'
import config from '../../src/payload.config'

const base = 'http://localhost:3000'
const production = Boolean(process.env.PLAYWRIGHT_STANDALONE_DIR || process.env.CI)
const slug = 'qa29-' + randomUUID()
const lists = [
  {
    key: 'articles',
    locale: 'en',
    path: '/en/articles',
    emptyQuery: '?page=99999',
    empty: 'empty',
    error: 'errorLife',
    detail: '/en/' + slug,
    title: 'QA-29 article',
  },
  {
    key: 'centers',
    locale: 'ru',
    path: '/ru/rescue-centers?site=sealrescue',
    emptyQuery: '&region=' + slug + '&phone=1',
    empty: 'emptyFilter',
    error: 'errorRescue',
    detail: '/ru/rescue-centers/' + slug,
    title: 'QA-29 center',
  },
] as const

let payload: Payload

// Use a transaction on an isolated local test database to hold real server reads.
// There is no request flag or test endpoint in the shipped app.
function dedicatedDatabase() {
  const uri = process.env.DATABASE_URI_TEST
  if (!uri || uri !== process.env.DATABASE_URI) return false
  const url = new URL(uri)
  return (
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
    /^\/sealife(?:_[a-z0-9]+)*_test$/.test(url.pathname) &&
    !url.search
  )
}

async function holdReads<T>(key: 'articles' | 'centers', inspect: () => Promise<T>) {
  if (!dedicatedDatabase()) throw new Error('QA-29 requires an isolated local test database')
  const client = await payload.db.pool.connect()
  try {
    await client.query('BEGIN')
    await client.query("SET LOCAL idle_in_transaction_session_timeout = '45s'")
    await client.query(
      key === 'articles'
        ? 'LOCK TABLE public.content IN ACCESS EXCLUSIVE MODE NOWAIT'
        : 'LOCK TABLE public.rescue_centers IN ACCESS EXCLUSIVE MODE NOWAIT',
    )
    return await inspect()
  } finally {
    try {
      await client.query('ROLLBACK')
    } finally {
      client.release()
    }
  }
}

test.beforeAll(async () => {
  test.setTimeout(120_000)
  if (production && !dedicatedDatabase())
    throw new Error(
      'Set DATABASE_URI_TEST and DATABASE_URI to the same disposable local sealife_*_test database for QA-29',
    )
  payload = await getPayload({ config })
  await payload.create({
    collection: 'content',
    locale: 'en',
    data: {
      slug,
      title: lists[0].title,
      type: 'article',
      publishedAt: new Date().toISOString(),
      _status: 'published',
    },
  })
  await payload.create({
    collection: 'rescue-centers',
    data: {
      slug,
      name: lists[1].title,
      country: 'GB',
      region: slug,
      status: 'needs_check',
      _status: 'published',
    },
  })
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  if (!payload) return
  for (const collection of ['content', 'rescue-centers'] as const) {
    await payload.delete({ collection, where: { slug: { equals: slug } } })
  }
})

// Observe the transition from an already painted skeleton to real cards. Ignore user input
// and use the largest session window (less than 5 s long, gaps below 1 s).
type Shift = PerformanceEntry & { hadRecentInput: boolean; value: number }

async function watchLayout(page: Page) {
  return page.evaluateHandle(async () => {
    if (!PerformanceObserver.supportedEntryTypes.includes('layout-shift')) {
      throw new Error('Chromium must support layout-shift entries')
    }
    await new Promise<void>((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => done())),
    )
    const entries: PerformanceEntry[] = []
    const observer = new PerformanceObserver((batch) => entries.push(...batch.getEntries()))
    observer.observe({ type: 'layout-shift' })
    return { entries, observer }
  })
}

async function finishLayout(watch: Awaited<ReturnType<typeof watchLayout>>) {
  const score = await watch.evaluate(async ({ entries, observer }) => {
    await document.fonts.ready
    await new Promise<void>((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => done())),
    )
    entries.push(...observer.takeRecords())
    observer.disconnect()
    let start = 0
    let previous = 0
    let current = 0
    let maximum = 0
    for (const { startTime, hadRecentInput, value } of entries as Shift[]) {
      if (hadRecentInput) continue
      if (current === 0 || startTime - previous >= 1000 || startTime - start >= 5000) {
        start = startTime
        current = 0
      }
      previous = startTime
      current += value
      maximum = Math.max(maximum, current)
    }
    return maximum
  })
  await watch.dispose()
  return score
}

for (const list of lists) {
  const url = base + list.path
  const link = (page: Page) => page.locator('main a[href="' + list.detail + '"]')
  const skeleton = (page: Page) => page.locator('main [aria-hidden="true"] .card-grid')
  const alert = (page: Page) => page.getByRole('main').getByRole('alert')

  async function expectPopulated(page: Page) {
    await expect(link(page)).toBeVisible()
    await expect(link(page)).toContainText(list.title)
    await expect(skeleton(page)).toHaveCount(0)
    await expect(alert(page)).toHaveCount(0)
    await expect(page.getByText(t(list.locale, list.empty), { exact: true })).toHaveCount(0)
  }

  async function openPending(page: Page) {
    const response = await page.goto(url, { waitUntil: 'commit' })
    expect(response?.status()).toBe(200)
    await expect(skeleton(page).locator('li').first()).toBeVisible({ timeout: 15_000 })
    await expect(link(page)).toHaveCount(0)
    await expect(alert(page)).toHaveCount(0)
    if (list.key === 'centers') {
      await expect(page.locator('main [role="status"]')).toContainText(t(list.locale, 'loading'))
    }
  }

  test.describe('QA-29 ' + list.key, () => {
    test('an empty result shows the localized message and no cards', async ({ page }) => {
      // Use an out-of-range page or our own phone-free region. Never clear an existing database.
      const response = await page.goto(url + list.emptyQuery)
      expect(response?.status()).toBe(200)
      const main = page.getByRole('main')
      await expect(main.getByText(t(list.locale, list.empty), { exact: true })).toBeVisible()
      await expect(main.locator('.card-grid, article[id^="center-"]')).toHaveCount(0)
      await expect(alert(page)).toHaveCount(0)
    })

    test('a published card links to its detail', async ({ page }) => {
      const response = await page.goto(url)
      expect(response?.status()).toBe(200)
      await expectPopulated(page)
    })

    test('a slow response shows a skeleton and keeps CLS within 0.1', async ({ page }) => {
      test.skip(!production, 'Requires the isolated production test server with lock_timeout')
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Network.enable')
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: 150,
        downloadThroughput: 1024 * 1024,
        uploadThroughput: 512 * 1024,
      })
      const watch = await holdReads(list.key, async () => {
        await openPending(page)
        return watchLayout(page)
      })
      await expectPopulated(page)
      await page.waitForLoadState('load')
      const cls = await finishLayout(watch)
      await test
        .info()
        .attach('card-layout-shift', { body: String(cls), contentType: 'text/plain' })
      expect(cls).toBeLessThanOrEqual(0.1)
    })

    test('the localized error offers a retry that recovers the list', async ({ page }) => {
      test.skip(!production, 'Requires the isolated production test server with lock_timeout')
      const message = alert(page)
      await holdReads(list.key, async () => {
        await openPending(page)
        // Let the test server reach its lock timeout, then release before retrying.
        await expect(message).toContainText(t(list.locale, list.error), { timeout: 20_000 })
        await expect(skeleton(page)).toHaveCount(0)
        await expect(link(page)).toHaveCount(0)
      })
      await message.getByRole('button', { name: t(list.locale, 'retry') }).click()
      await expectPopulated(page)
    })
  })
}

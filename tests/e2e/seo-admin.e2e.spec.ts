import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { getPayload, type Payload } from 'payload'
import config from '../../src/payload.config.js'
import { login } from '../helpers/login'

// M3-T06. A per-worker report and disposable accounts. No production URLs are fetched.
const BASE = 'http://localhost:3000'
const AUDIT = '/admin/seo-audit'
const marker = `audit-${randomUUID()}`
const story = `/${marker}-story`
const other = `/${marker}-related`
const rescue = `/rescue-centers/${marker}`
const findings = [
  { site: 'sealife', locale: 'en', path: story, issue: 'title', confidence: 'high' },
  { site: 'sealife', locale: 'ru', path: story, issue: 'title', confidence: 'high' },
  { site: 'sealrescue', locale: 'en', path: rescue, issue: 'title', confidence: 'high' },
  {
    site: 'sealife',
    locale: 'en',
    path: `/${marker}-copy`,
    issue: 'duplicate',
    relatedPath: other,
    confidence: 'low',
  },
  { site: 'sealrescue', locale: 'de', path: '/privacy', issue: 'description', confidence: 'high' },
]

let payload: Payload
let runId: number
const accountIds: number[] = []

test.beforeAll(async () => {
  test.setTimeout(120_000)
  payload = await getPayload({ config: await config })
  const checkedAt = new Date().toISOString()
  const run = await payload.create({
    collection: 'agent-runs',
    data: {
      agentName: 'seo',
      status: 'success',
      startedAt: checkedAt,
      finishedAt: checkedAt,
      logs: {
        version: 1,
        checkedAt,
        complete: true,
        total: 6,
        checked: 6,
        truncated: false,
        findings,
      },
    },
  })
  runId = run.id
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  // Payload's default instance is shared with later files in the Playwright worker.
  try {
    if (runId) await payload.delete({ collection: 'agent-runs', id: runId })
  } finally {
    await Promise.all(accountIds.map((id) => payload.delete({ collection: 'users', id })))
  }
})

type Role = 'admin' | 'editor' | 'viewer' | 'translator'

async function signIn(page: Page, role: Role) {
  // Never reuse the report marker for credentials. The admin shell includes the current user.
  const user = { role, email: `seo-ui-${randomUUID()}@test.local`, password: randomUUID() }
  const account = await payload.create({ collection: 'users', data: user })
  accountIds.push(account.id)
  await login({ page, user })
  // Use the signed-in browser for same-origin session and access checks.
  const actual = await page.evaluate(async () => {
    const response = await fetch('/api/users/me?depth=0')
    return (await response.json()).user?.role
  })
  expect(actual).toBe(role)
}

test.afterEach(async ({ page }) => {
  // Playwright owns the isolated context. End the Payload session before it is disposed.
  if (page.isClosed()) return
  try {
    await page.request.post(`${BASE}/api/users/logout`, {
      headers: { Origin: BASE },
      timeout: 10_000,
    })
  } finally {
    await page.context().clearCookies()
  }
})

async function checkRunAccess(page: Page, permitted: boolean) {
  const runs = `${BASE}/api/agent-runs`
  for (const url of [`${runs}/${runId}?depth=0`, `${runs}?where[id][equals]=${runId}&depth=0`]) {
    const { status, containsMarker } = await page.evaluate(
      async ({ url, marker }) => {
        const response = await fetch(url, { redirect: 'error' })
        return { status: response.status, containsMarker: (await response.text()).includes(marker) }
      },
      { url, marker },
    )
    expect(permitted ? [200] : [200, 403, 404]).toContain(status)
    expect(containsMarker).toBe(permitted)
  }
}

for (const role of ['admin', 'editor'] as const) {
  test(`M3-T06 · ${role} can inspect and filter the latest SEO audit`, async ({ page }) => {
    test.setTimeout(180_000)
    await signIn(page, role)
    const link = page.getByRole('link', { name: 'SEO audit', exact: true })
    await expect(link).toHaveAttribute('href', AUDIT)
    // Payload can collapse its sidebar into an inert drawer at this viewport.
    await page.goto(BASE + AUDIT)
    await expect(page.getByRole('heading', { name: 'SEO audit', exact: true })).toBeVisible()
    const rows = page.getByRole('table', { name: 'SEO audit' }).locator('tbody tr')
    await expect(rows).toHaveCount(findings.length)
    const storyURL = `https://sealife.info/en${story}`
    for (const url of [
      storyURL,
      `https://sealife.info/ru${story}`,
      `https://sealife.info/en${other}`,
      `https://sealrescue.info/en${rescue}`,
      'https://sealrescue.info/de/privacy',
    ]) {
      await expect(rows.getByRole('link', { name: url, exact: true })).toHaveAttribute('href', url)
    }

    // Each of the other three relevant rows differs from the wanted row by just one filter.
    const site = page.getByRole('combobox', { name: 'Site', exact: true })
    const locale = page.getByRole('combobox', { name: 'Locale', exact: true })
    const issue = page.getByRole('combobox', { name: 'Issue', exact: true })
    const apply = page.getByRole('button', { name: 'Apply filters', exact: true })
    await site.selectOption('sealife')
    await locale.selectOption('en')
    await issue.selectOption('title')
    await apply.click()
    await expect(rows).toHaveCount(1)
    await expect(rows.getByRole('link', { name: storyURL, exact: true })).toBeVisible()
    await expect(site).toHaveValue('sealife')
    await expect(locale).toHaveValue('en')
    await expect(issue).toHaveValue('title')
    await locale.selectOption('de')
    await apply.click()
    await expect(rows).toHaveCount(0)
    await expect(
      page.getByRole('status').filter({ hasText: 'No findings match these filters.' }),
    ).toBeVisible()
    await page.getByRole('link', { name: 'Clear filters', exact: true }).click()
    await expect(rows).toHaveCount(findings.length)
    await checkRunAccess(page, true)
  })
}

for (const role of ['viewer', 'translator'] as const) {
  test(`M3-T06 · ${role} receives no SEO results in navigation, HTML or REST`, async ({ page }) => {
    test.setTimeout(180_000)
    await signIn(page, role)
    await expect(page.locator(`a[href="${AUDIT}"]`)).toHaveCount(0)
    const response = await page.goto(BASE + AUDIT)
    expect(response).not.toBeNull()
    // Next can stream a notFound() boundary after the HTTP response has started.
    expect([200, 404]).toContain(response!.status())
    expect((await response!.text()).includes(marker)).toBe(false)
    await expect(page.getByRole('heading', { name: 'SEO audit', exact: true })).toHaveCount(0)
    await expect(page.locator(`a[href="${AUDIT}"]`)).toHaveCount(0)
    expect((await page.content()).includes(marker)).toBe(false)
    await checkRunAccess(page, false)
  })
}

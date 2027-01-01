import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { getPayload, type Payload } from 'payload'
import { sourceHashOf } from '../../src/content/localeStatus.js'
import config from '../../src/payload.config.js'
import { login } from '../helpers/login'

const BASE = 'http://localhost:3000'
const route = '/admin/translations'
const marker = `draft-${randomUUID()}`
const original = `Harbour seal ${marker}`
const intermediate = `Grey seal ${marker}`
const current = `Ringed seal ${marker}`
const translated = `Обыкновенный тюлень ${marker}`
let payload: Payload
let id: number
const accountIds: number[] = []
const url = () => `${BASE}${route}?collection=content&id=${id}`

// With no router state, Next expects an empty _rsc key. Reject redirects so a login page or
// cache-key normalization can never stand in for the actual server component response.
const readFlight = (page: Page) =>
  page.request.get(url() + '&_rsc=', {
    headers: { Origin: BASE, RSC: '1', Accept: 'text/x-component' },
    maxRedirects: 0,
  })

test.beforeAll(async () => {
  test.setTimeout(120_000)
  payload = await getPayload({ config: await config })
  const draft = { collection: 'content', locale: 'en', draft: true } as const
  const doc = await payload.create({
    ...draft,
    data: { type: 'article', title: original, slug: marker, _status: 'draft' },
  })
  id = doc.id
  const readSource = () => payload.findByID({ ...draft, id, fallbackLocale: false, depth: 0 })
  const source = await readSource()
  expect(source.title).toBe(original)
  const sourceHash = sourceHashOf(source)
  await payload.update({
    ...draft,
    id,
    locale: 'ru',
    data: { title: translated, provenance: { aiTranslated: true }, _status: 'draft' },
  })
  const saved = await readSource()
  expect(saved.localeStatus?.find((row) => row.locale === 'ru')).toMatchObject({
    status: 'current',
    sourceHash,
  })

  // The translation refers to the first EN revision, not the immediately preceding one.
  for (const title of [intermediate, current]) {
    await payload.update({ ...draft, id, data: { title, _status: 'draft' } })
  }
  const latest = await readSource()
  expect(latest).toMatchObject({ title: current, _status: 'draft' })
  expect(sourceHashOf(latest)).not.toBe(sourceHash)
  expect(latest.localeStatus?.find((row) => row.locale === 'ru')).toMatchObject({
    status: 'stale',
    sourceHash,
  })
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  try {
    if (id) await payload.delete({ collection: 'content', id })
  } finally {
    await Promise.all(accountIds.map((id) => payload.delete({ collection: 'users', id })))
  }
})

async function signIn(page: Page, role: 'translator' | 'viewer') {
  const user = { role, email: `translations-${randomUUID()}@test.local`, password: randomUUID() }
  const account = await payload.create({ collection: 'users', data: user })
  accountIds.push(account.id)
  await login({ page, user })
  const actual = await page.evaluate(async () => {
    const response = await fetch('/api/users/me?depth=0')
    return (await response.json()).user?.role
  })
  expect(actual).toBe(role)
}

test.afterEach(async ({ page }) => {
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

test('M3-T12 · translator compares a draft with the exact source used for RU', async ({ page }) => {
  test.setTimeout(180_000)
  await signIn(page, 'translator')
  await page.goto(url())
  await expect(page.getByRole('heading', { name: 'Translations', exact: true })).toBeVisible()
  // A streamed admin page can contain a hidden copy during hydration. Scope the
  // comparison to this draft and require exactly one visible stale status.
  const record = page.getByRole('heading', { level: 2, name: marker }).locator('..')
  const table = record.getByRole('table', { name: 'Translation comparison' })
  await expect(table).toBeVisible()
  for (const text of [original, current, translated]) {
    await expect(table.getByText(text, { exact: true })).toBeVisible()
  }
  const ru = table.locator('td:last-child')
  await expect(ru.getByText('Machine translation', { exact: true })).toBeVisible()
  await expect(table).not.toContainText(intermediate)
  const status = record.getByText('Out of date', { exact: true }).filter({ visible: true })
  await expect(status).toHaveCount(1)
  await expect(status).toBeVisible()
  const flight = await readFlight(page)
  expect(flight.status()).toBe(200)
  expect(flight.headers()['content-type']).toContain('text/x-component')
  expect(await flight.text()).toContain(current)
})

test('M3-T12 · viewer gets no comparison link or draft in HTML or RSC', async ({ page }) => {
  test.setTimeout(180_000)
  await signIn(page, 'viewer')
  const links = page.locator(`a[href^="${route}"]`)
  await expect(links).toHaveCount(0)
  const response = await page.goto(url())
  expect(response).not.toBeNull()
  // A streamed notFound() boundary can still return HTTP 200.
  expect([200, 404]).toContain(response!.status())
  expect((await response!.text()).includes(marker)).toBe(false)
  await expect(links).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Translations', exact: true })).toHaveCount(0)
  await expect(page.getByRole('table', { name: 'Translation comparison' })).toHaveCount(0)
  expect((await page.content()).includes(marker)).toBe(false)

  const flight = await readFlight(page)
  expect([200, 404]).toContain(flight.status())
  if (flight.ok()) expect(flight.headers()['content-type']).toContain('text/x-component')
  expect((await flight.text()).includes(marker)).toBe(false)
})

test('M1-T08 · filter game drafts by missing translation and inspect the source', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const slug = 'translate-' + randomUUID()
  const game = await payload.create({
    collection: 'games',
    draft: true,
    locale: 'en',
    data: { slug, title: 'Check a game ' + slug, _status: 'draft' },
  })
  try {
    await signIn(page, 'translator')
    await page.goto(BASE + route + '?collection=games&state=missing')
    const row = page.getByRole('row').filter({ hasText: slug })
    await expect(row.getByText('Missing', { exact: true })).toBeVisible()
    await row.getByRole('link', { name: slug }).click()
    await expect(page.getByRole('table', { name: 'Translation comparison' })).toContainText(
      'Check a game ' + slug,
    )
    await expect(page.getByText('Translation missing', { exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Open RU in editor' })).toHaveAttribute(
      'href',
      '/admin/collections/games/' + game.id + '?locale=ru',
    )
  } finally {
    await payload.delete({ collection: 'games', id: game.id })
  }
})

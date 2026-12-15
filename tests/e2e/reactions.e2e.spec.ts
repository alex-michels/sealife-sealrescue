import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { getPayload, type Payload } from 'payload'
import config from '../../src/payload.config'
import { reactionKey } from '../../src/content/reactions'

const url = 'http://localhost:3000'
const slug = 'reaction-' + randomUUID()
const memory = 'sl-reaction-memory'
const api = '/api/reactions/increment'
let payload: Payload
let contentId: number

test.beforeAll(async () => {
  test.setTimeout(120_000)
  payload = await getPayload({ config })
  const post = await payload.create({
    collection: 'content',
    locale: 'en',
    data: { slug, title: 'Test reactions', type: 'article', _status: 'published' },
  })
  contentId = post.id
  await payload.update({
    collection: 'content',
    id: contentId,
    locale: 'ru',
    data: { title: 'Проверка реакций', _status: 'published' },
  })
  await payload.create({
    collection: 'content',
    locale: 'en',
    data: { slug: slug + '-page', title: 'Test static page', type: 'page', _status: 'published' },
  })
})
test.afterAll(async () => {
  test.setTimeout(120_000)
  if (!payload || !contentId) return
  await payload.delete({
    collection: 'reactions',
    where: { key: { equals: reactionKey(contentId) } },
  })
  await payload.delete({ collection: 'content', where: { slug: { in: [slug, slug + '-page'] } } })
})

test.beforeEach(async ({ context }) => {
  await context.addCookies([{ name: 'sl-consent', value: 'denied.v1', url }])
})

test('anonymous votes work without storage, only opted-in marks persist across translations', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000)
  // Verify the strict contract before checking that the article starts with zero votes.
  // This also compiles the Payload route on a cold Next development server.
  const invalid = await request.post(url + api, {
    headers: { origin: url },
    data: { contentId, locale: 'en', emoji: '🦭', count: 999 },
    timeout: 60_000,
  })
  expect(invalid.status()).toBe(400)
  const calls: string[] = []
  page.on('request', (req) => {
    if (req.url().endsWith(api)) calls.push(req.method())
  })
  await page.goto(url + '/en/' + slug)
  const group = page.getByRole('group', { name: 'Reactions' })
  const readMemory = () => page.evaluate((key) => localStorage.getItem(key), memory)
  const seal = group.getByRole('button', { name: /^Seal / })
  const memorySetting = group.getByRole('checkbox', { name: /Remember my reactions/ })
  await expect(memorySetting).not.toBeChecked()
  await expect(seal).toHaveAccessibleName('Seal 0')
  const response = page.waitForResponse(url + api)
  await seal.press('Enter')
  expect((await response).status()).toBe(200)
  await expect(seal).toHaveAccessibleName('Seal 1')
  await expect(seal).toBeDisabled()
  await expect(seal).toHaveAttribute('aria-pressed', 'true')
  expect(await readMemory()).toBeNull()

  await memorySetting.check()
  const love = group.getByRole('button', { name: /^Love / })
  await love.click()
  await expect(love).toHaveAccessibleName('Love 1')
  await expect.poll(readMemory).toContain('❤️')
  expect(await readMemory()).not.toContain('🦭')
  expect(calls).toEqual(['POST', 'POST'])

  await page.goto(url + '/ru/' + slug)
  const ru = page.getByRole('group', { name: 'Реакции' })
  await expect(ru.getByRole('button', { name: 'Любовь 1' })).toBeDisabled()
  await expect(ru.getByRole('button', { name: 'Тюлень 1' })).toBeEnabled()
  await page.goto(url + '/en/cookies')
  await expect(page.getByRole('checkbox', { name: /Remember my reactions/ })).toBeChecked()
  await page.getByRole('button', { name: 'Reject all' }).click()
  await expect.poll(readMemory).toBeNull()
  await page.goto(url + '/en/' + slug)
  await expect(memorySetting).not.toBeChecked()
  await expect(love).toHaveAccessibleName('Love 1')
  await expect(love).toBeEnabled()
  expect(calls).toHaveLength(2)
})

test('rate limits leave a retry available and do not replay POSTs or remember failed votes', async ({
  page,
}) => {
  let hits = 0
  await page.route('**' + api, async (route) => {
    hits++
    await route.fulfill({ status: 429, json: {}, headers: { 'Retry-After': '60' } })
  })
  await page.goto(url + '/en/' + slug)
  const group = page.getByRole('group', { name: 'Reactions' })
  const cry = group.getByRole('button', { name: 'Cry 0' })
  await group.getByRole('checkbox').check()
  await cry.click()
  await expect(group.getByRole('alert')).toContainText('Too many reactions')
  await expect(cry).toBeEnabled()
  await expect(cry).toHaveAttribute('aria-pressed', 'false')
  expect(await page.evaluate((key) => localStorage.getItem(key), memory)).toBeNull()
  expect(hits).toBe(1)
})

test('service pages and rescue settings omit reaction controls, direct writes remain protected', async ({
  page,
  request,
}) => {
  await page.goto(url + '/en/' + slug + '-page')
  await expect(page.getByRole('heading', { name: 'Test static page' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Reactions' })).toHaveCount(0)
  await page.goto(url + '/en/cookies?site=sealrescue')
  await expect(page.locator('html')).toHaveAttribute('data-site', 'sealrescue')
  await expect(page.getByRole('checkbox', { name: /Remember my reactions/ })).toHaveCount(0)
  const direct = await request.post(url + '/api/reactions', {
    data: { key: reactionKey(contentId), emoji: '😂', count: 999 },
  })
  expect([401, 403]).toContain(direct.status())
})

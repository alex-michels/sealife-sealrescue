import { createHash, randomUUID } from 'node:crypto'
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { getPayload, type Payload } from 'payload'
import sharp from 'sharp'
import config from '../../src/payload.config.js'
import { shareCardPath } from '../../src/site/shareCardPath.js'

// M1-T11. Metadata always points to the production origin. Fetch only from the test server.
const BASE = 'http://localhost:3000'
const ORIGIN = 'https://sealife.info'
const RUN = `share-${randomUUID()}`
const title = {
  article: { en: 'Footprints in the morning fog', ru: 'Следы в утреннем тумане' },
  game: { en: 'Race past the buoy', ru: 'Наперегонки до буя' },
  quiz: 'Which cove would you choose?',
  draft: 'An unpublished harbour story',
}
type Card = Parameters<typeof shareCardPath>[0]
const created: { collection: Card['collection']; id: number }[] = []
let payload: Payload
let articleId: number
let gameId: number
let quizId: number
let draftId: number

test.beforeAll(async () => {
  test.setTimeout(120_000)
  payload = await getPayload({ config: await config })
  const article = await payload.create({
    collection: 'content',
    locale: 'en',
    data: { type: 'article', title: title.article.en, slug: `${RUN}-story`, _status: 'published' },
  })
  articleId = article.id
  created.push({ collection: 'content', id: articleId })
  await payload.update({
    collection: 'content',
    id: articleId,
    locale: 'ru',
    data: { title: title.article.ru, _status: 'published' },
  })

  const game = await payload.create({
    collection: 'games',
    locale: 'en',
    data: { title: title.game.en, slug: `${RUN}-game`, _status: 'published' },
  })
  gameId = game.id
  created.push({ collection: 'games', id: gameId })
  await payload.update({
    collection: 'games',
    id: gameId,
    locale: 'ru',
    data: { title: title.game.ru, _status: 'published' },
  })

  const quiz = await payload.create({
    collection: 'quizzes',
    locale: 'en',
    data: {
      title: title.quiz,
      slug: `${RUN}-quiz`,
      questions: [
        {
          question: 'Choose a cove',
          options: [
            { text: 'North', isCorrect: true },
            { text: 'South', isCorrect: false },
          ],
        },
      ],
      _status: 'published',
    },
  })
  quizId = quiz.id
  created.push({ collection: 'quizzes', id: quizId })

  const draft = await payload.create({
    collection: 'content',
    locale: 'en',
    draft: true,
    data: { type: 'article', title: title.draft, slug: `${RUN}-draft`, _status: 'draft' },
  })
  draftId = draft.id
  created.push({ collection: 'content', id: draftId })
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const { collection, id } of created) await payload.delete({ collection, id })
  // Payload is shared with the next spec in this worker.
})

async function checkCard(page: Page, request: APIRequestContext, path: string, card: Card) {
  const response = await page.goto(BASE + path)
  expect(response?.status()).toBe(200)
  const expected = shareCardPath(card)
  expect(expected).toMatch(
    new RegExp(`^/share/${card.locale}/${card.collection}/${card.id}/[a-f0-9]{16}\\.png$`),
  )
  const og = (field: string) => page.locator(`meta[property="og:${field}"]`)
  const twitter = (field: string) => page.locator(`meta[name="twitter:${field}"]`)
  await expect(og('url')).toHaveAttribute('content', ORIGIN + path.split('?')[0])
  await expect(twitter('card')).toHaveAttribute('content', 'summary_large_image')
  for (const meta of [og, twitter]) {
    await expect(meta('title')).toHaveAttribute('content', card.title)
    await expect(meta('image')).toHaveAttribute('content', ORIGIN + expected)
    await expect(meta('image:alt')).toHaveAttribute('content', /\S/)
    expect(await meta('image:alt').getAttribute('content')).toContain(card.title)
  }
  await expect(og('image:width')).toHaveAttribute('content', '1200')
  await expect(og('image:height')).toHaveAttribute('content', '630')

  const image = await request.get(BASE + expected, { maxRedirects: 0 })
  expect(image.status()).toBe(200)
  expect(image.headers()['content-type']).toMatch(/^image\/png(?:;|$)/i)
  const png = sharp(await image.body())
  expect(await png.metadata()).toMatchObject({ format: 'png', width: 1200, height: 630 })
  // Compare rendered pixels so changing only the PNG metadata cannot pass a title update.
  const pixels = createHash('sha256')
    .update(await png.raw().toBuffer())
    .digest('hex')
  return { path: expected, pixels }
}

async function expectMissing(request: APIRequestContext, path: string) {
  const response = await request.get(BASE + path, { maxRedirects: 0 })
  expect(response.status(), path).toBe(404)
}

test('article cards use the translation and retire the previous title version', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000)
  const article = { collection: 'content', id: articleId, kind: 'article' } as const
  const path = `/en/${RUN}-story`
  const en = await checkCard(page, request, path, {
    ...article,
    locale: 'en',
    title: title.article.en,
  })
  const ru = await checkCard(page, request, `/ru/${RUN}-story`, {
    ...article,
    locale: 'ru',
    title: title.article.ru,
  })
  const etag = (await request.get(BASE + en.path)).headers().etag
  expect(etag).toBeTruthy()
  const conditional = () => request.get(BASE + en.path, { headers: { 'If-None-Match': etag } })
  expect((await conditional()).status()).toBe(304)
  await expectMissing(request, en.path + '?site=sealrescue')
  expect(en.path).not.toBe(ru.path)
  expect(en.pixels).not.toBe(ru.pixels)

  const revised = 'A winter afternoon on the rocks'
  await payload.update({
    collection: 'content',
    id: articleId,
    locale: 'en',
    data: { title: revised, _status: 'published' },
  })
  const next = await checkCard(page, request, path, { ...article, locale: 'en', title: revised })
  expect(next.path).not.toBe(en.path)
  expect(next.pixels).not.toBe(en.pixels)
  await expectMissing(request, en.path)
  expect((await conditional()).status()).toBe(404)
})

test('game pages advertise their own localised cards', async ({ page, request }) => {
  test.setTimeout(120_000)
  const game = { collection: 'games', id: gameId, kind: 'game' } as const
  const en = await checkCard(page, request, `/en/games/${RUN}-game`, {
    ...game,
    locale: 'en',
    title: title.game.en,
  })
  const ru = await checkCard(page, request, `/ru/games/${RUN}-game`, {
    ...game,
    locale: 'ru',
    title: title.game.ru,
  })
  expect(en.pixels).not.toBe(ru.pixels)
})

test('quiz answers, scores and query data never enter the share URL or picture', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000)
  const quiz = {
    collection: 'quizzes',
    id: quizId,
    kind: 'quiz',
    locale: 'en',
    title: title.quiz,
  } as const
  const path = `/en/quizzes/${RUN}-quiz`
  const initial = await checkCard(page, request, path, quiz)
  await expect(page.locator('input[name="q0"]')).toHaveCount(2)
  for (const answer of [0, 1]) {
    const result = await checkCard(
      page,
      request,
      `${path}?done=1&q0=${answer}&ref=private-test-marker`,
      quiz,
    )
    await expect(page.locator('main')).toContainText(answer === 0 ? '1 / 1' : '0 / 1')
    expect(result).toEqual(initial)
  }
  // A correct key for the source title under the missing translation must not enable fallback.
  await expectMissing(request, shareCardPath({ ...quiz, locale: 'ru' }))
})

test('a known draft key, invalid key, legal-only locale and unsupported collection return 404', async ({
  request,
}) => {
  test.setTimeout(120_000)
  await expectMissing(
    request,
    shareCardPath({
      collection: 'content',
      kind: 'article',
      locale: 'en',
      id: draftId,
      title: title.draft,
    }),
  )
  const valid = shareCardPath({
    collection: 'games',
    id: gameId,
    kind: 'game',
    title: title.game.en,
    locale: 'en',
  })
  expect((await request.get(BASE + valid, { maxRedirects: 0 })).status()).toBe(200)
  const badKey = valid.replace(/[0-9a-f](?=\.png$)/, (char) => (char === '0' ? '1' : '0'))
  expect(badKey).not.toBe(valid)
  await expectMissing(request, badKey)
  await expectMissing(request, valid.replace('/en/', '/de/'))
  await expectMissing(request, valid.replace('/games/', '/users/'))
})

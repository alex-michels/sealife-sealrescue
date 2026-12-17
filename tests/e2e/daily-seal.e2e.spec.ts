import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { getPayload } from 'payload'
import config from '../../src/payload.config'
import { DAILY_COOKIE } from '../../src/daily/identity'

const base = 'http://localhost:3000'

test('M1-T24 · daily routes are only available on SeaLife in English and Russian', async ({
  request,
}) => {
  for (const path of ['de/daily', 'en/daily?site=sealrescue']) {
    const response = await request.get(base + '/' + path)
    expect(response.status()).toBe(404)
  }
  const rejected = await request.post(base + '/en/daily/streak?site=sealife', {
    headers: { origin: 'https://other.invalid' },
    form: { action: 'forget' },
  })
  expect(rejected.status()).toBe(403)
})

test('M1-T24 · daily cards, deliberate opt-in, one visit across languages and deletion', async ({
  page,
}) => {
  test.setTimeout(150_000)
  const payload = await getPayload({ config })
  const slug = 'daily-' + randomUUID()
  const cleanup: Array<() => Promise<unknown>> = []
  const cookie = async () =>
    (await page.context().cookies(base)).find((item) => item.name === DAILY_COOKIE)
  try {
    const species = await payload.create({
      collection: 'species',
      locale: 'en',
      data: {
        slug,
        name: 'Test species',
        latin: 'Test',
        facts: [{ text: 'Daily test fact' }],
        _status: 'published',
      },
    })
    cleanup.push(() => payload.delete({ collection: 'species', id: species.id }))
    const meme = await payload.create({
      collection: 'content',
      locale: 'en',
      data: { slug, type: 'meme', title: 'Daily test meme', _status: 'published' },
    })
    cleanup.push(() => payload.delete({ collection: 'content', id: meme.id }))
    const quiz = await payload.create({
      collection: 'quizzes',
      locale: 'en',
      data: {
        slug,
        title: 'Daily test quiz',
        _status: 'published',
        questions: [
          {
            question: 'Select the first option',
            options: [{ text: 'First', isCorrect: true }, { text: 'Second' }],
          },
        ],
      },
    })
    cleanup.push(() => payload.delete({ collection: 'quizzes', id: quiz.id }))

    await page.setViewportSize({ width: 320, height: 780 })
    await page.goto(base + '/en/memes?site=sealife')
    await page.locator('main a[href="/en/daily"]').press('Enter')
    await expect(page.getByRole('heading', { name: 'Seal of the day' })).toBeVisible()
    await expect(page.locator('main a[href*="/species/"]').first()).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Meme of the day' })).toBeVisible()
    expect(await cookie()).toBeUndefined()
    const question = page.locator('#question')
    await question.getByRole('radio').first().press('Space')
    await question.getByRole('button').press('Enter')
    await expect(question.getByRole('status')).toBeVisible()
    expect(await cookie()).toBeUndefined()
    const streak = page.locator('#streak')
    await streak.getByRole('button', { name: 'Start a streak' }).press('Enter')
    await expect(streak.getByRole('heading')).toHaveText('Days in a row · 1')
    expect(await cookie()).toMatchObject({ httpOnly: true, sameSite: 'Lax' })
    await page.reload()
    await expect(streak.getByRole('heading')).toHaveText('Days in a row · 1')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)

    await page.goto(base + '/ru/daily')
    await expect(streak.getByRole('heading')).toHaveText('Дней подряд · 1')
    await expect(page.locator('main')).not.toContainText('Daily test')
    await streak.getByRole('button', { name: 'Удалить серию' }).press('Enter')
    await expect(streak.getByRole('heading')).toHaveText('Дней подряд · 0')
    expect(await cookie()).toBeUndefined()
  } finally {
    for (const remove of cleanup.reverse()) await remove()
  }
})

import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { getPayload, type Payload } from 'payload'
import config from '../../src/payload.config'
import myths from '../../docs/editorial/quizzes/seal-myths.json'

const slug = 'quiz-cards-' + randomUUID()
let payload: Payload
let id: number | undefined

test.beforeAll(async () => {
  test.setTimeout(120_000)
  payload = await getPayload({ config })
  const created = await payload.create({
    collection: 'quizzes',
    locale: 'en',
    data: {
      _status: 'published',
      slug,
      title: myths.title.en,
      questions: myths.questions.map((q) => ({
        card: 'myth',
        sourceUrl: q.source.url,
        question: q.question.en,
        explanation: q.explanation.en,
        options: q.options.map((o) => ({ text: o.text.en, isCorrect: o.isCorrect })),
      })),
    },
  })
  id = created.id
  await payload.update({
    collection: 'quizzes',
    locale: 'ru',
    id,
    data: {
      _status: 'published',
      title: myths.title.ru,
      questions: created.questions?.map((row, i) => ({
        ...row,
        question: myths.questions[i].question.ru,
        explanation: myths.questions[i].explanation.ru,
        options: row.options?.map((option, j) => ({
          ...option,
          text: myths.questions[i].options[j].text.ru,
        })),
      })),
    },
  })
})

test.afterAll(async () => {
  if (id) await payload.delete({ collection: 'quizzes', id })
})

test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 720 } })

for (const locale of ['en', 'ru'] as const) {
  test(
    'M1-T21 ' + locale + ' cards, inline sources and server score work without JS',
    async ({ page }) => {
      await page.goto(`http://localhost:3000/${locale}/quizzes/${slug}`)
      const main = page.getByRole('main')
      await expect(main.getByRole('heading', { level: 1 })).toHaveText(myths.title[locale])
      const cards = main.locator('fieldset')
      await expect(cards).toHaveCount(myths.questions.length)
      for (const [i, question] of myths.questions.entries()) {
        const card = cards.nth(i)
        const details = card.locator('summary')
        await expect(details).toBeHidden()
        const answer = question.options.find((o) => o.isCorrect)!
        await card.getByRole('radio', { name: answer.text[locale] }).check()
        await details.click()
        await expect(card.getByText(question.explanation[locale], { exact: true })).toBeVisible()
        await expect(card.getByRole('link')).toHaveAttribute('href', question.source.url)
      }
      await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 320)
      await main.locator('button[type="submit"]').click()
      await expect(main.getByText('8 / 8', { exact: true })).toBeVisible()
      await expect(main.locator('a[rel="noreferrer"]')).toHaveCount(8)
      await expect(main.getByText(myths.questions[0].explanation[locale])).toBeVisible()
    },
  )
}

import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { getPayload, type Payload } from 'payload'
import config from '../../src/payload.config'
import myths from '../../docs/editorial/quizzes/seal-myths.json'

import species from '../../docs/editorial/quizzes/guess-the-seal.json'
import { isSilhouette } from '../../src/content/quiz'

test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 720 } })

for (const quiz of [myths, species]) {
  test.describe(quiz.slug, () => {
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
          title: quiz.title.en,
          questions: quiz.questions.map((q) => ({
            card: 'cue' in q && isSilhouette(q.cue) ? q.cue : 'myth',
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
          title: quiz.title.ru,
          questions: created.questions?.map((row, i) => ({
            ...row,
            question: quiz.questions[i].question.ru,
            explanation: quiz.questions[i].explanation.ru,
            options: row.options?.map((option, j) => ({
              ...option,
              text: quiz.questions[i].options[j].text.ru,
            })),
          })),
        },
      })
    })

    test.afterAll(async () => {
      if (id) await payload.delete({ collection: 'quizzes', id })
    })

    for (const locale of ['en', 'ru'] as const) {
      test(locale + ' cards, inline sources and server score work without JS', async ({ page }) => {
        await page.goto(`http://localhost:3000/${locale}/quizzes/${slug}`)
        const main = page.getByRole('main')
        await expect(main.getByRole('heading', { level: 1 })).toHaveText(quiz.title[locale])
        const cards = main.locator('fieldset')
        await expect(cards).toHaveCount(quiz.questions.length)
        for (const [i, question] of quiz.questions.entries()) {
          const card = cards.nth(i)
          const picture = card.locator('svg')
          if (quiz === species) {
            await expect(picture).toHaveAttribute('aria-hidden', 'true')
            await expect(picture).toBeVisible()
            await expect(card.getByText(question.question[locale], { exact: true })).toBeVisible()
          } else await expect(picture).toHaveCount(0)
          const details = card.locator('summary')
          await expect(details).toBeHidden()
          const answer = question.options.find((o) => o.isCorrect)!
          const radio = card.getByRole('radio', { name: answer.text[locale], exact: true })
          await radio.focus()
          await radio.press('Space')
          await expect(radio).toBeChecked()
          await radio.press('Tab')
          await expect(details).toBeFocused()
          await details.press('Enter')
          await expect(card.getByText(question.explanation[locale], { exact: true })).toBeVisible()
          await expect(card.getByRole('link')).toHaveAttribute('href', question.source.url)
        }
        await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 320)
        await main.locator('button[type="submit"]').click()
        const total = quiz.questions.length
        await expect(main.getByText(total + ' / ' + total, { exact: true })).toBeVisible()
        await expect(main.locator('a[rel="noreferrer"]')).toHaveCount(total)
        await expect(main.locator('ol > li > div > svg')).toHaveCount(quiz === species ? total : 0)
        await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 320)
        await expect(main.getByText(quiz.questions[0].explanation[locale])).toBeVisible()
      })
    }
  })
}

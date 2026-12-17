import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { getPayload, type Payload } from 'payload'
import config from '../../src/payload.config'

const slug = 'quiz-board-' + randomUUID()
const origin = 'http://localhost:3000'
const en = origin + '/en/quizzes/' + slug
const ru = origin + '/ru/quizzes/' + slug
const cookie = 'sl-quiz-player'
let payload: Payload
let quizId: number

test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 780 } })

test.beforeAll(async () => {
  test.setTimeout(120_000)
  payload = await getPayload({ config })
  const created = await payload.create({
    collection: 'quizzes',
    locale: 'en',
    data: {
      _status: 'published',
      title: 'Two dots',
      slug,
      questions: ['A', 'B'].map((letter) => ({
        question: 'Choose two dots · ' + letter,
        options: [{ text: 'One' }, { text: 'Two', isCorrect: true }],
      })),
    },
  })
  quizId = created.id
  await payload.update({
    collection: 'quizzes',
    id: quizId,
    locale: 'ru',
    data: {
      _status: 'published',
      title: 'Две точки',
      questions: created.questions?.map((q, i) => ({
        ...q,
        question: 'Выберите две точки · ' + (i + 1),
        options: q.options?.map((o, j) => ({ ...o, text: j === 0 ? 'Одна' : 'Две' })),
      })),
    },
  })
})

test.afterEach(async () => {
  if (quizId)
    await payload.delete({ collection: 'quiz-scores', where: { quizId: { equals: quizId } } })
})

test.afterAll(async () => {
  if (quizId) await payload.delete({ collection: 'quizzes', id: quizId })
})

async function player(page: Page) {
  return (await page.context().cookies()).find((c) => c.name === cookie)
}

async function answer(page: Page, first: 0 | 1) {
  await page.locator(`input[name=q0][value="${first}"]`).check()
  await page.locator('input[name=q1][value="1"]').check()
}

async function enter(page: Page) {
  const submitted = page.waitForResponse(
    (r) => r.url() === en + '/ranking' && r.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Join the leaderboard', exact: true }).click()
  await expect(page).toHaveURL(/#quiz-board$/)
  const response = await submitted
  expect(response.status()).toBe(303)
  const fields = new URLSearchParams(response.request().postData() ?? '')
  expect([...fields.keys()].sort()).toEqual(['done', 'q0', 'q1', 'round'])
  expect(fields.get('round')).toBeTruthy()
  expect(new URL(page.url()).searchParams.has('round')).toBe(false)
  expect(new URL(page.url()).hash).toBe('#quiz-board')
}

test('M1-T28 · no-JS opt-in, public best, edited URL, improvement and removal', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const board = page.getByRole('region', { name: 'Weekly leaderboard' })
  const rows = board.locator('tbody tr')
  const submit = page.getByRole('button', { name: 'Check answers', exact: true })

  await page.goto(en)
  await expect(page.getByRole('link', { name: 'Weekly leaderboard' })).toHaveAttribute(
    'href',
    '#quiz-board',
  )
  await expect(board).toContainText('No scores yet this week.')
  await expect(page.getByText(/sl-quiz-player/)).toBeVisible()
  await answer(page, 1)
  await submit.click()
  expect(new URL(page.url()).searchParams.has('round')).toBe(false)
  await expect(board).toContainText('No scores yet this week.')
  expect(await player(page)).toBeUndefined()

  await page.goto(en)
  await answer(page, 0)
  await enter(page)
  await expect(board).toContainText('Your weekly best')
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('1 / 2')
  const name = (await rows.getByRole('rowheader').textContent()) ?? ''
  expect(name).toContain('· You')
  expect(await player(page)).toMatchObject({ httpOnly: true })
  await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 320)

  // A shareable GET result is not a request to change a stored entry.
  await page.goto(en + '?done=1&q0=1&q1=1')
  await expect(page.getByText('2 / 2', { exact: true })).toBeVisible()
  await expect(page.locator('button[name=round]')).toHaveCount(0)
  await expect(rows).toContainText('1 / 2')

  await page.goto(ru)
  await expect(page.locator('#quiz-board')).toContainText(
    'На этой неделе здесь ещё нет результатов.',
  )
  await page.goto(en)
  await answer(page, 1)
  await enter(page)
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('2 / 2')
  await expect(rows.getByRole('rowheader')).toHaveText(name)
  await page.goto(en)
  await answer(page, 0)
  await enter(page)
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('2 / 2')
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([])

  await board.getByText('Remove my score', { exact: true }).press('Enter')
  await board.getByRole('button', { name: 'Confirm removal' }).click()
  await expect(board).toContainText('No scores yet this week.')
  await expect(board.getByText('Your weekly best')).toHaveCount(0)
  expect(await player(page)).toBeDefined()
})

test('M1-T28 · incomplete Russian entry gives actionable feedback without storing a score', async ({
  page,
}) => {
  await page.goto(ru)
  await page.locator('input[name=q0][value="1"]').check()
  await page.getByRole('button', { name: 'Войти в рейтинг' }).press('Enter')
  const board = page.getByRole('region', { name: 'Рейтинг недели' })
  await expect(board.getByRole('alert')).toContainText('ответьте на все вопросы')
  await expect(board.locator('tbody tr')).toHaveCount(0)
  expect(await player(page)).toBeUndefined()
  await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 320)
})

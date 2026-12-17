import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { issueRound, judge, player, quizScope, type QuizScope } from '@/content/quizRound'
import { readStandings, recordScore, removeScore } from '@/content/quizStandings'

let payload: Payload
let board: QuizScope
let quizId: number
const slug = 'rank-' + randomUUID()
const tickets: string[] = []

beforeAll(async () => {
  payload = await getPayload({ config })
  const quiz = await payload.create({
    collection: 'quizzes',
    locale: 'en',
    data: {
      _status: 'published',
      title: 'Choose B',
      slug,
      questions: ['First', 'Second'].map((question) => ({
        question,
        options: [{ text: 'A' }, { text: 'B', isCorrect: true }],
      })),
    },
  })
  quizId = quiz.id
  board = quizScope(quiz, 'en')!
}, 120_000)

afterAll(async () => {
  if (tickets.length)
    await payload.delete({ collection: 'quiz-rounds', where: { nonce: { in: tickets } } })
  if (quizId) {
    await payload.delete({ collection: 'quiz-scores', where: { quizId: { equals: quizId } } })
    await payload.delete({ collection: 'quizzes', id: quizId })
  }
  await payload?.db.destroy?.()
}, 60_000)

function answer(score: number) {
  const result = judge(
    board,
    new URLSearchParams({
      round: issueRound(board),
      done: '1',
      q0: score > 0 ? '1' : '0',
      q1: score > 1 ? '1' : '0',
    }),
  )
  if (result.error) throw Error(result.error)
  tickets.push(result.nonce)
  return result
}

it('M1-T28 · one use across concurrent submissions, best score wins and deletion is scoped', async () => {
  const first = player(board, undefined, true)!
  const second = player(board, undefined, true)!
  const once = answer(1)
  const accepted = await Promise.all(
    [first, second].map((entry) => recordScore(payload, board, entry.key, once)),
  )
  expect(accepted.filter(Boolean)).toHaveLength(1)
  const winner = accepted[0] ? first : second
  const other = accepted[0] ? second : first
  expect((await readStandings(payload, board)).top).toHaveLength(1)
  const results = await Promise.all(
    [0, 2, 1].map((score) => recordScore(payload, board, winner.key, answer(score))),
  )
  expect(results).toEqual([true, true, true])
  await recordScore(payload, board, other.key, answer(2))
  const { top, mine } = await readStandings(payload, board, winner.key)
  expect(top).toHaveLength(2)
  expect(mine).toMatchObject({ rank: 1, score: 2, mine: true })
  expect(top.map((row) => row.rank)).toEqual([1, 1])
  expect(Object.keys(top[0]).sort()).toEqual(['alias', 'mine', 'rank', 'score'])
  expect((await readStandings(payload, board)).mine).toBeNull()
  await removeScore(payload, board, winner.key)
  expect(await recordScore(payload, board, winner.key, once)).toBe(false)
  const left = await readStandings(payload, board, winner.key)
  expect(left.mine).toBeNull()
  expect(left.top).toHaveLength(1)
  await removeScore(payload, board, other.key)
}, 30_000)

it('M1-T28 · top ten plus private position, stale publications reject pending entries', async () => {
  for (let i = 0; i < 10; i++)
    await recordScore(payload, board, player(board, undefined, true)!.key, answer(1))
  const me = player(board, undefined, true)!
  await recordScore(payload, board, me.key, answer(0))
  const result = await readStandings(payload, board, me.key)
  expect(result.top).toHaveLength(10)
  expect(result.top.every((row) => !row.mine && row.rank === 1)).toBe(true)
  expect(result.mine).toMatchObject({ score: 0, rank: 11, mine: true })
  const pending = answer(2)
  const edited = await payload.update({
    collection: 'quizzes',
    id: quizId,
    locale: 'en',
    data: { title: 'Revised', _status: 'published' },
  })
  expect(await recordScore(payload, board, me.key, pending)).toBe(false)
  expect((await readStandings(payload, quizScope(edited, 'en')!)).top).toEqual([])
}, 30_000)

import { describe, expect, it } from 'vitest'
import type { Quiz } from '@/payload-types'
import { issueRound, judge, player, quizScope } from '@/content/quizRound'

const now = Date.parse('2026-12-20T23:59:50Z')
const quiz: Quiz = {
  id: 8,
  slug: 'fixture',
  title: 'Pick A',
  _status: 'published',
  createdAt: new Date(now).toISOString(),
  updatedAt: new Date(now).toISOString(),
  questions: [{ question: 'A?', options: [{ text: 'A', isCorrect: true }, { text: 'B' }] }],
}
const board = quizScope(quiz, 'en', new Date(now))!
const round = issueRound(board, now)
const response = (query = 'q0=0') => new URLSearchParams('done=1&round=' + round + '&' + query)
describe('M1-T28 · signed quiz rounds', () => {
  it('only eligible, complete, scorable versions are ranked', () => {
    for (const override of [
      { _status: 'draft' as const },
      { title: ' ' },
      { questions: [] },
      { questions: [{ question: '', options: [{ text: 'A' }, { text: 'B' }] }] },
      { questions: [{ question: 'A?', options: [{ text: 'A' }, { text: 'B' }] }] },
    ])
      expect(quizScope({ ...quiz, ...override }, 'en')).toBeNull()
  })
  it('scores on the server, rejects score fields and ambiguous or missing answers', () => {
    const result = judge(board, response(), now)
    expect(result.score).toBe(1)
    expect(result.review?.toString()).toBe('done=1&q0=0')
    expect(judge(board, response('q0=1'), now).score).toBe(0)
    for (const q of [
      'q0=2',
      'q0=-1',
      'q0=',
      'q0=01',
      'q0=0&q0=1',
      'q0=0&score=1',
      'q0=0&alias=A',
      'q1=0',
      '',
    ])
      expect(judge(board, response(q), now).error).toBe('incomplete')
  })
  it('binds to quiz, language, revision, UTC week and a 45 minute window', () => {
    expect(board.endsAt).toBe('2026-12-21T00:00:00.000Z')
    for (const next of [
      quizScope(quiz, 'ru', new Date(now))!,
      quizScope({ ...quiz, id: 9 }, 'en', new Date(now))!,
      quizScope({ ...quiz, updatedAt: new Date(now - 1).toISOString() }, 'en', new Date(now))!,
    ])
      expect(judge(next, response(), now).error).toBe('stale')
    expect(judge(board, response(), now - 1).error).toBe('stale')
    expect(judge(board, response(), now + 10_000).error).toBe('stale')
    const expired = response()
    expired.set('round', issueRound(board, now - 45 * 60_000))
    expect(judge(board, expired, now).error).toBe('stale')
    for (const invalid of ['no', round.slice(0, -1) + (round.endsWith('0') ? '1' : '0')]) {
      const form = response()
      form.set('round', invalid)
      expect(judge(board, form, now).error).toBe('stale')
    }
  })
  it('reading never creates a player, and cookies expire or are scoped by locale', () => {
    expect(player(board, undefined)).toBeNull()
    const { key, cookie } = player(board, undefined, true)!
    expect(player(board, cookie)).toEqual({ key, cookie: undefined })
    expect(player(board, cookie + 'x')).toBeNull()
    expect(player(quizScope(quiz, 'ru', new Date(now))!, cookie)).toBeNull()
    expect(player(quizScope(quiz, 'en', new Date(now + 10_000))!, cookie)).toBeNull()
    expect(player(quizScope({ ...quiz, id: 2 }, 'en', new Date(now))!, cookie)?.key).not.toBe(key)
  })
})

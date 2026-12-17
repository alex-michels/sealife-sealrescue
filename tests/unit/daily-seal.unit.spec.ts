import { afterEach, describe, expect, it, vi } from 'vitest'
import { sameOrigin } from '../../src/endpoints/publicRequest'
import { dailyAnswer, dailyQuestions } from '../../src/daily/edition'
import { dailyId, dailyKey, dailyToken, lifetime } from '../../src/daily/identity'

describe('M1-T24 · daily selection and opt-in', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('only serves a localised question with distinct choices and one valid answer', () => {
    const yes = { text: 'A', isCorrect: true }
    const no = { text: 'B' }
    const complete = { question: 'Choose A', options: [yes, no] }
    expect(
      dailyQuestions([
        { options: [yes, no] },
        { ...complete, options: [yes, { text: null }] },
        { ...complete, options: [no, { text: 'C' }] },
        { ...complete, options: [yes, { text: 'C', isCorrect: true }] },
        { ...complete, options: [yes, { text: ' a ' }] },
        { ...complete, card: 'myth' },
        complete,
      ]),
    ).toEqual([complete])
    expect(dailyQuestions(null)).toEqual([])
  })

  it('counts valid participation regardless of correctness and rejects stale or invalid input', () => {
    const edition = {
      revision: 'today',
      challenge: {
        quiz: { id: 1, title: 'Test', slug: 'test' },
        question: {
          question: 'Choose A',
          options: [{ text: 'A', isCorrect: true }, { text: 'B' }],
        },
      },
    }
    expect(dailyAnswer(edition, 'today', '0')?.isRight).toBe(true)
    expect(dailyAnswer(edition, 'today', '1')?.isRight).toBe(false)
    for (const invalid of ['', '01', '-1', '2', '1.0', undefined, ['1']])
      expect(dailyAnswer(edition, 'today', invalid)).toBeNull()
    expect(dailyAnswer(edition, 'yesterday', '0')).toBeNull()
    expect(dailyAnswer({ revision: 'today', challenge: undefined }, 'today', '0')).toBeNull()
  })

  it('separates form tickets from signed cookies, rejects changes and expires on time', () => {
    vi.stubEnv('PAYLOAD_SECRET', 'test-only-daily-secret')
    const now = new Date('2026-01-01T10:00:00Z')
    const ticket = dailyToken('start', now)
    const id = dailyId('start', ticket, now)!
    expect(id).toHaveLength(48)
    expect(dailyId('cookie', ticket, now)).toBeNull()
    expect(dailyId('start', ticket, new Date(+now + 3_600_000))).toBeNull()
    const cookie = dailyToken('cookie', now, id)
    expect(dailyId('cookie', cookie, new Date(+now + lifetime * 1000 - 1))).toBe(id)
    expect(dailyId('cookie', cookie, new Date(+now + lifetime * 1000))).toBeNull()
    expect(dailyId('cookie', undefined, now)).toBeNull()
    expect(dailyId('cookie', cookie + 'a', now)).toBeNull()
    expect(
      dailyId('cookie', cookie.slice(0, -1) + (cookie.endsWith('0') ? '1' : '0'), now),
    ).toBeNull()
    expect(dailyKey(id)).toHaveLength(64)
    expect(dailyKey(id)).not.toContain(id)
    vi.stubEnv('PAYLOAD_SECRET', 'another-test-key')
    expect(dailyId('cookie', cookie, now)).toBeNull()
    vi.stubEnv('PAYLOAD_SECRET', '')
    expect(() => dailyToken('cookie', now, id)).toThrow('Missing daily signing key')
  })

  it('allows same-origin Sealife or local forms only', () => {
    const dailyOrigin = (headers: Headers) =>
      sameOrigin({ headers, url: 'http://localhost:3000/en/daily/streak' })
    const origin = 'https://sealife.info'
    const host = 'sealife.info'
    expect(dailyOrigin(new Headers({ origin, host }))).toBe(true)
    expect(
      dailyOrigin(new Headers({ origin: 'http://localhost:3000', host: 'localhost:3000' })),
    ).toBe(true)
    expect(dailyOrigin(new Headers({ origin, host, 'sec-fetch-site': 'cross-site' }))).toBe(false)
    expect(
      dailyOrigin(new Headers({ origin: 'https://sealrescue.info', host: 'sealrescue.info' })),
    ).toBe(false)
    expect(dailyOrigin(new Headers({ origin: 'http://sealife.info', host }))).toBe(false)
    expect(dailyOrigin(new Headers({ origin, host: 'localhost' }))).toBe(false)
    expect(dailyOrigin(new Headers({ host }))).toBe(false)
  })
})

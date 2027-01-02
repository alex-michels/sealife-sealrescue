import { describe, expect, it } from 'vitest'
import {
  catalogReview,
  localeRevision,
  asStamp,
  catalogComparison,
} from '@/content/translationReview'

const now = '2026-12-21T00:00:00.000Z'
const en = { title: 'Play', excerpt: 'A game', how: 'Press space' }
const ru = { title: 'Играть', excerpt: 'Игра', how: 'Нажмите пробел' }
const base = { catalog: 'games', en, ru, prior: null, targetSave: true, now } as const

describe('M1-T08 · catalog translations', () => {
  it('distinguishes missing, partial and unreviewed without treating shared data as a translation', () => {
    expect(catalogReview({ ...base, ru: {} }).status).toBe('missing')
    expect(catalogReview({ ...base, en: {} }).status).toBeNull()
    expect(catalogReview({ ...base, ru: { title: 'Игра' }, reviewer: 3 })).toMatchObject({
      status: 'review',
      complete: false,
      stamp: { reviewedBy: null },
    })
    expect(catalogReview(base).status).toBe('review')
    expect(asStamp({ reviewedBy: 42 })).toBeNull()
    expect(
      catalogReview({
        ...base,
        catalog: 'rescue-centers',
        en: { name: 'Shared', phone: '123' },
        ru: { name: 'Shared' },
      }),
    ).toMatchObject({ stamp: null, status: null })
  })
  it('keeps the original source through EN changes, no-op RU saves, and edits outside the projection', () => {
    const approved = catalogReview({ ...base, reviewer: 3 })
    expect(approved).toMatchObject({
      status: 'current',
      stamp: { reviewedBy: 3, reviewedAt: now, translatedAt: now },
    })
    const source = {
      ...base,
      prior: approved.stamp,
      en: { ...en, how: 'Press enter' },
      targetSave: false,
    }
    expect(catalogReview(source).status).toBe('stale')
    expect(catalogReview({ ...source, targetSave: true }).status).toBe('stale')
    expect(catalogReview({ ...source, targetSave: true, reviewer: 5 }).status).toBe('current')
    expect(catalogReview({ ...base, prior: approved.stamp, en: { ...en, coverSeed: 8 } })).toEqual(
      approved,
    )
    expect(
      catalogComparison('games', { ...source.en, translationReview: approved.stamp }, ru),
    ).toMatchObject({ status: 'stale', baseline: 'unavailable', translatedAt: now })
    const edited = { ...ru, how: 'Другая кнопка' }
    expect(catalogReview({ ...base, prior: approved.stamp, ru: edited })).toMatchObject({
      status: 'review',
      stamp: { reviewedAt: null, reviewedBy: null },
    })
    expect(catalogReview({ ...source, ru: edited })).toMatchObject({
      status: 'review',
      stamp: null,
    })
    expect(catalogReview({ ...source, ru: {} }).status).toBe('missing')
  })
  it('checks nested facts and each quiz option by row ID, never by answer position or correctness', () => {
    const q = {
      id: 'a',
      question: 'Q',
      options: [
        { id: 'one', text: 'a' },
        { id: 'two', text: 'b' },
      ],
    }
    const source = { title: 'Quiz', questions: [q] }
    const right = {
      ...q,
      question: 'Вопрос',
      options: [
        { id: 'two', text: 'б' },
        { id: 'one', text: 'а' },
      ],
    }
    const review = (question: unknown) =>
      catalogReview({
        ...base,
        catalog: 'quizzes',
        en: source,
        ru: { title: 'Квиз', questions: [question] },
        reviewer: 4,
      })
    expect(review(right).status).toBe('current')
    expect(review({ ...right, options: [right.options[0]] }).status).toBe('review')
    expect(review({ ...right, options: [right.options[0], right.options[0]] }).status).toBe(
      'review',
    )
    const fact = { name: 'Name', facts: [{ id: 'f', text: 'A' }] }
    const hash = localeRevision('species', fact, 'en')
    expect(hash).not.toBe(
      localeRevision('species', { ...fact, facts: [{ id: 'f', text: 'B' }] }, 'en'),
    )
    expect(hash).toBe(localeRevision('species', { ...fact, latin: 'X' }, 'en'))
    expect(
      localeRevision(
        'rescue-centers',
        { phone: '1', address: 'x', website: 'https://example.net' },
        'ru',
      ),
    ).toBeNull()
  })
})

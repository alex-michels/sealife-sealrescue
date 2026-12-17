import { describe, expect, it } from 'vitest'
import { sourceHashOf } from '@/content/localeStatus'
import {
  compareTranslations,
  contentBaselineHash,
  translationCollections,
} from '@/content/translationDiff'

const body = (text: string) => ({
  root: { children: [{ type: 'paragraph', children: [{ type: 'text', text }] }] },
})
const original = { title: 'Seal', body: body('At sea'), seo: { metaTitle: 'Original' } }
const ru = { title: 'Тюлень', body: body('В море') }
const translatedAt = '2026-07-26T14:00:00.000Z'
const hash = sourceHashOf(original)
const tracker = { locale: 'ru', sourceHash: hash, status: 'current', translatedAt }
const current = { ...original, localeStatus: [{ locale: 'en' }, tracker] }

describe('M3-T12 · EN baseline and translation state', () => {
  it('uses the RU hash, not the summary or SEO fields, and skips unnecessary history reads', () => {
    const en = { ...current, translationStatus: 'stale', seo: { metaDescription: 'New SEO' } }
    expect(contentBaselineHash(en)).toBeUndefined()
    const diff = compareTranslations('content', en, ru, [original])
    expect(diff).toMatchObject({ status: 'current', baseline: 'none', translatedAt })
    expect(diff.rows).toContainEqual({ field: 'seo.metaDescription', en: 'New SEO', ru: '' })
    expect(diff.rows.some((row) => 'previous' in row || 'changed' in row)).toBe(false)
  })

  it('uses only an exact historical hash, including empty previous and deleted current values', () => {
    const en = { ...current, title: 'Grey seal', body: null, excerpt: 'A new lead' }
    expect(contentBaselineHash(en)).toBe(hash)
    const diff = compareTranslations('content', en, ru, [
      null,
      { ...original, body: body('Wrong version') },
      original,
    ])
    expect(diff).toMatchObject({ status: 'stale', baseline: 'matched', translatedAt })
    expect(diff.rows).toEqual([
      { field: 'title', en: 'Grey seal', ru: 'Тюлень', previous: 'Seal', changed: true },
      { field: 'excerpt', en: 'A new lead', ru: '', previous: '', changed: true },
      { field: 'body', en: '', ru: 'В море', previous: 'At sea', changed: true },
      { field: 'seo.metaTitle', en: 'Original', ru: '' },
      { field: 'seo.metaDescription', en: '', ru: '' },
    ])
  })

  it('distinguishes unchanged fields from an unavailable revision', () => {
    const en = { ...current, title: 'Grey seal' }
    const matched = compareTranslations('content', en, ru, [original])
    expect(matched.rows).toContainEqual({
      field: 'body',
      en: 'At sea',
      ru: 'В море',
      changed: false,
    })
    const missing = compareTranslations('content', en, ru, [{ title: 'Another seal' }])
    expect(missing).toMatchObject({ status: 'stale', baseline: 'unavailable' })
    expect(missing.rows.some((row) => 'previous' in row || 'changed' in row)).toBe(false)
  })

  it('does not trust an absent or malformed tracker, a partial translation or an empty source', () => {
    expect(compareTranslations('content', original, ru).status).toBe('unknown')
    expect(compareTranslations('content', null, ru).status).toBe('noSource')
    expect(compareTranslations('content', { title: '  ' }, ru).status).toBe('noSource')
    expect(compareTranslations('content', current, { body: ru.body }).status).toBe('missing')
    expect(compareTranslations('content', current, { ...ru, body: body(' ') }).status).toBe(
      'review',
    )
    const invalid = {
      ...original,
      localeStatus: [{ ...tracker, sourceHash: 'invalid', translatedAt: 'private' }],
    }
    expect(contentBaselineHash(invalid)).toBeUndefined()
    const diff = compareTranslations('content', invalid, ru)
    expect(diff.status).toBe('review')
    expect(diff).not.toHaveProperty('translatedAt')
  })

  it.each(['missing', 'review'])('preserves caution for a filled RU record marked %s', (status) => {
    const en = { ...original, localeStatus: [{ ...tracker, status }] }
    expect(compareTranslations('content', en, ru).status).toBe('review')
    expect(compareTranslations('content', { ...en, title: 'New' }, ru).status).toBe('stale')
  })
})

describe('M3-T12 · allowlisted localized text', () => {
  it('keeps visible Lexical text and boundaries without link, upload, user or source data', () => {
    const en = {
      title: 'Seal',
      sources: [{ url: 'private' }],
      provenance: { reviewedBy: { email: 'private' } },
      body: {
        root: {
          children: [
            {
              type: 'paragraph',
              children: [
                { type: 'text', text: 'Sea' },
                { type: 'link', url: 'private', children: [{ type: 'text', text: 'ls' }] },
                { type: 'linebreak' },
                { type: 'text', text: 'rest' },
              ],
            },
            { type: 'upload', value: { text: 'private' } },
            { type: 'paragraph', children: [{ type: 'text', text: 'ashore' }] },
          ],
        },
      },
    }
    const diff = compareTranslations('content', en, ru)
    expect(diff.rows).toContainEqual({ field: 'body', en: 'Seals rest ashore', ru: 'В море' })
    expect(JSON.stringify(diff)).not.toContain('private')
  })

  it('pairs species facts by ID and keeps one-sided or ambiguous records separate', () => {
    const en = {
      name: 'Seal',
      latin: 'private',
      region: 'Baltic',
      size: '1 m',
      facts: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }, { text: 'C' }],
    }
    const target = {
      name: 'Тюлень',
      facts: [{ id: 'b', text: 'Б' }, { id: 'a', text: 'А' }, { text: 'В' }],
    }
    const diff = compareTranslations('species', en, target)
    expect(diff.status).toBe('unknown')
    expect(diff.rows.map((row) => row.field).slice(0, 5)).toEqual([
      'name',
      'region',
      'size',
      'excerpt',
      'body',
    ])
    expect(diff.rows.slice(5)).toEqual([
      { field: 'facts[1].text', en: 'A', ru: 'А' },
      { field: 'facts[2].text', en: 'B', ru: 'Б' },
      { field: 'facts[3].text', en: 'C', ru: '' },
      { field: 'facts[4].text', en: '', ru: 'В' },
    ])
    expect(JSON.stringify(diff)).not.toContain('private')
  })

  it('keeps each option under its own question despite reordered arrays and hides the answer key', () => {
    const a = { id: 1, text: 'A', isCorrect: true }
    const b = { id: 2, text: 'B', isCorrect: false }
    const en = {
      title: 'Quiz',
      questions: [
        { id: 'one', question: 'First?', options: [a, b], explanation: 'Because' },
        { id: 'two', question: 'Next?' },
      ],
    }
    const target = {
      title: 'Квиз',
      questions: [
        { id: 'two', question: 'Дальше?' },
        {
          id: 'one',
          question: 'Первый?',
          options: [
            { id: 2, text: 'Б' },
            { id: 1, text: 'А' },
          ],
        },
      ],
    }
    const diff = compareTranslations('quizzes', en, target)
    expect(diff.rows.slice(2, 7)).toEqual([
      { field: 'questions[1].question', en: 'First?', ru: 'Первый?' },
      { field: 'questions[1].options[1].text', en: 'A', ru: 'А' },
      { field: 'questions[1].options[2].text', en: 'B', ru: 'Б' },
      { field: 'questions[1].explanation', en: 'Because', ru: '' },
      { field: 'questions[2].question', en: 'Next?', ru: 'Дальше?' },
    ])
    expect(JSON.stringify(diff)).not.toContain('isCorrect')
  })

  it('distinguishes a missing translation from optional blank rescue descriptions', () => {
    const center = { name: 'private', address: 'private', email: 'private', phone: 'private' }
    const en = { ...center, description: body('Help') }
    const compare = (a: unknown, b: unknown) => compareTranslations('rescue-centers', a, b)
    expect(compare(center, center).status).toBe('unknown')
    expect(compare(center, { description: body('Помощь') }).status).toBe('noSource')
    expect(compare(en, center)).toEqual({
      rows: [{ field: 'description', en: 'Help', ru: '' }],
      baseline: 'none',
      status: 'missing',
    })
  })

  it('compares localized hours and service area when the center schema includes them', () => {
    const en = { operatingHours: 'Daily', serviceArea: 'Coast', emergencyPhone: 'private' }
    const ru = { operatingHours: 'Ежедневно', serviceArea: null, website: 'private' }
    const result = compareTranslations('rescue-centers', en, ru)
    expect(result.status).toBe('review')
    expect(result.rows).toEqual([
      { field: 'description', en: '', ru: '' },
      { field: 'operatingHours', en: 'Daily', ru: 'Ежедневно' },
      { field: 'serviceArea', en: 'Coast', ru: '' },
    ])
    expect(compareTranslations('rescue-centers', en, {}).status).toBe('missing')
    expect(compareTranslations('rescue-centers', en, { ...ru, serviceArea: 'Берег' }).status).toBe(
      'unknown',
    )
  })

  it('ignores game embeds and restricts collections to those with supported routes', () => {
    expect(translationCollections).toEqual([
      'content',
      'species',
      'quizzes',
      'games',
      'rescue-centers',
    ])
    const game = { title: 'Game', embed: 'private', excerpt: 'Intro', how: 'Tap' }
    expect(compareTranslations('games', game, null)).toEqual({
      status: 'missing',
      baseline: 'none',
      rows: [
        { field: 'title', en: 'Game', ru: '' },
        { field: 'excerpt', en: 'Intro', ru: '' },
        { field: 'how', en: 'Tap', ru: '' },
      ],
    })
  })
})

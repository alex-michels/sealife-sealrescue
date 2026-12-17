import { describe, expect, it } from 'vitest'
import { buildMemory, checkSegment, hintsFor } from '@/agents/translationMemory'
import { glossaryTerms } from '@/seed/glossaryTerms'

const localized = (locale: 'en' | 'ru') =>
  glossaryTerms.map((term, i) => ({
    id: i + 1,
    source: term.source,
    translation: locale === 'en' ? term.en : term.source,
    variants: term.variants?.[locale] ?? null,
    note: locale === 'ru' ? term.note : null,
    conservationAssessment: term.conservationAssessment,
    doNotTranslate: term.doNotTranslate ?? false,
  }))

const en = localized('en')
const ru = localized('ru')
const memory = buildMemory(en, ru)
const shared = { id: 1, source: 'тюлень' }
const seal = { ...shared, translation: 'seal' }

describe('M1-T09 · bilingual translation memory', () => {
  it('joins locales by ID and has a stable JSON representation across response orders', () => {
    expect(buildMemory([...en].reverse(), ru)).toEqual(memory)
    expect(buildMemory(en, [...ru].reverse())).toEqual(JSON.parse(JSON.stringify(memory)))
    expect(buildMemory([seal], [shared], ['B', 'A', 'A'])).toEqual(
      buildMemory([seal], [shared], ['A', 'B']),
    )
  })

  it('retains both haul-out alternatives, with the editorial distinction in the RU notes', () => {
    const [hint] = hintsFor('A haul-out, another HAUL-OUT.', memory)
    expect(hint.english).toBe('haul-out')
    expect(hint.options.map((o) => o.russian).sort()).toEqual(['залёжка', 'лежбище'])
    expect(hint.options.every((o) => o.note.includes('фоцид'))).toBe(true)
    expect(hintsFor('haul-out site', memory)[0].options.map((o) => o.russian)).toEqual(['залёжка'])
  })

  it('matches EN aliases with their RU variants, longest first at each boundary', () => {
    const hints = hintsFor('GRAY   seal, northern fur seal, seal baby, gray seal.', memory)
    expect(hints.map((h) => h.english)).toEqual(['gray seal', 'northern fur seal', 'seal baby'])
    expect(hints[0].options[0]).toMatchObject({
      russian: 'серый тюлень',
      variants: ['длинномордый тюлень', 'тевяк'],
    })
    expect(hints[2].options[0]).toMatchObject({
      russian: 'детёныш тюленя',
      variants: ['тюль-малыш'],
      locked: false,
    })
    expect(hintsFor('Sealing unseal sealЯ Яseal seal_1', memory)).toEqual([])
    expect(hintsFor('Galápagos fur seal'.normalize('NFD'), memory)[0].options[0].russian).toBe(
      'галапагосский морской котик',
    )
  })

  it('preserves canonical RU keys, deduplicates variants and treats metacharacters literally', () => {
    const row = { ...shared, translation: 's(eal)?', note: 'EN note' }
    const target = {
      ...shared,
      translation: 'форма',
      variants: [{ value: 'форма' }],
      note: 'RU note',
    }
    const glossary = buildMemory([row, { ...row, id: 2 }], [target, { ...target, id: 2 }])
    expect(hintsFor('s(eal)?', glossary)).toEqual([
      {
        english: 's(eal)?',
        options: [
          { russian: 'тюлень', variants: ['форма'], note: 'RU note\nEN note', locked: false },
        ],
      },
    ])
    expect(hintsFor('seal', glossary)).toEqual([])
    expect(hintsFor('unknown', glossary)).toEqual([])
  })

  it('rejects empty or inconsistent locale snapshots, duplicates and malformed variants', () => {
    for (const [left, right] of [
      [[], []],
      [[seal], []],
      [
        [seal, seal],
        [shared, shared],
      ],
      [[seal], [{ ...shared, id: 2 }]],
      [[seal], [{ ...shared, source: 'другое' }]],
      [[seal], [{ ...shared, doNotTranslate: true }]],
      [[seal], [{ ...shared, updatedAt: '2026-12-01T00:00:00Z' }]],
      [[shared], [shared]],
      [[seal], [{ ...shared, variants: [{ value: ' ' }] }]],
      [[{ ...seal, id: -1 }], [shared]],
    ]) {
      expect(() => buildMemory(left, right)).toThrow('invalid_translation_memory')
    }
    expect(() => buildMemory([seal], [shared], ['x'.repeat(513)])).toThrow(
      'invalid_translation_memory',
    )
    expect(() => buildMemory([seal], [shared], Array(1001).fill('x'.repeat(500)))).toThrow(
      'invalid_translation_memory',
    )
  })
})

describe('M3-T02 · immutable values in a translation segment', () => {
  it('allows inflection and punctuation changes around immutable values', () => {
    expect(() =>
      checkSegment(
        'One grey seal (Halichoerus grypus), 3 m. Visit https://example.org/a?x=3.',
        'О сером тюлене (Halichoerus grypus), 3 м. См. https://example.org/a?x=3!',
        memory,
      ),
    ).not.toThrow()
  })

  it('protects the original spelling, variants and repeated names even inside longer terms', () => {
    const name = { id: 2, source: 'Brand', doNotTranslate: true }
    const alias = { ...name, variants: [{ value: 'Seal' }] }
    const longer = { ...seal, translation: 'seal rescue' }
    const glossary = buildMemory([alias, longer], [name, shared])
    expect(hintsFor('Brand', glossary)[0].options[0].locked).toBe(true)
    expect(() =>
      checkSegment('Brand at Seal rescue', 'Brand в Seal rescue', glossary),
    ).not.toThrow()
    expect(() => checkSegment('Brand at Seal rescue', 'Brand в центре', glossary)).toThrow(
      'translation_integrity',
    )
    expect(() => checkSegment('Brand Brand', 'Brand', glossary)).toThrow('translation_integrity')
    expect(() => checkSegment('Brand', 'BRAND', glossary)).toThrow('translation_integrity')
  })

  it('protects exact center names, postal addresses and scientific names from Payload', () => {
    const names = ['Harbour Centre', '20 Main Street', 'Pusa hispida botnica']
    const glossary = buildMemory([seal], [shared], names)
    for (const name of names) {
      expect(() => checkSegment(name, '20', glossary)).toThrow('translation_integrity')
      expect(() => checkSegment('Seal', name, glossary)).toThrow('translation_integrity')
      expect(() => checkSegment(name, name, glossary)).not.toThrow()
    }
    expect(() => checkSegment(names[2], 'Pusa hispida', glossary)).toThrow('translation_integrity')
    expect(() => checkSegment('Phoca vitulina', 'тюлень', glossary)).toThrow(
      'translation_integrity',
    )
  })

  it.each([
    ['https://example.org/help', 'https://example.org/home'],
    ['rescue.example.org', 'спасение'],
    ['news@test.example', 'info@test.example'],
    ['+44 (0) 123 456-789', '+44 (0) 123-456-789'],
    ['+1 202 555 0123', '1 202 555 0123'],
    ['Age 12 to 15', 'Возраст от 15 до 12'],
    ['At 3.5%', 'При 3.5'],
    ['Seal', 'Тюлень 42'],
    ['Pusa hispida', 'Pusa caspica'],
  ])('rejects changes to %s', (source, target) => {
    expect(() => checkSegment(source, target, memory)).toThrow('translation_integrity')
  })
})

import { describe, expect, it } from 'vitest'
import { answerableQuestions, quizReference, type QuizQuestion } from '@/content/quiz'
import { citations, entrySchema, packProposal } from '@/agents/editorialPack'
import myths from '../../docs/editorial/quizzes/seal-myths.json'

const card: QuizQuestion = {
  card: 'myth',
  question: 'A claim',
  explanation: 'A reason',
  sourceUrl: 'https://example.org/study',
  options: [{ text: 'Myth' }, { text: 'Fact', isCorrect: true }],
}

describe('M1-T21 editorial cards', () => {
  it('only counts complete cards with one answer and a usable source', () => {
    const incomplete = { text: '   ', isCorrect: true }
    expect(
      answerableQuestions([
        { ...card, explanation: '   ' },
        { ...card, sourceUrl: null },
        { ...card, options: [{ text: 'Myth' }, { text: ' MYTH ', isCorrect: true }] },
        { ...card, card: 'unknown' },
        { ...card, options: card.options?.map((o) => ({ ...o, isCorrect: true })) },
        { ...card, options: [...card.options!, { text: 'Maybe' }] },
        { ...card, card: null, options: [...card.options!, incomplete] },
        card,
      ]),
    ).toEqual([card])
    expect(quizReference(card.sourceUrl)?.hostname).toBe('example.org')
    for (const url of [
      '//example.org',
      'bad',
      'http://example.org',
      'javascript:alert(1)',
      'https://a@b.test',
      'https://a.test:8080',
      'https://a.test/' + 'a'.repeat(2048),
    ])
      expect(quizReference(url)).toBeNull()
  })

  it('keeps a single source relationship if a study supports two cards', () => {
    const repeated = structuredClone(myths)
    repeated.questions[1].source = { ...repeated.questions[0].source, checkedAt: '2025-01-01' }
    const refs = citations(entrySchema.parse(repeated))
    expect(refs).toHaveLength(7)
    expect(refs[0]).toEqual({ url: repeated.questions[0].source.url, checkedAt: '2025-01-01' })
  })

  it('pins bilingual claims and their sources to the release manifest', () => {
    const entry = entrySchema.parse(myths)
    const refs = citations(entry)
    const ids = refs.map((_, i) => i + 1)
    expect(refs).toHaveLength(8)
    expect(packProposal(entry, ids)).toMatchObject({ targetCollection: 'quizzes', sources: ids })
    const changed = structuredClone(myths)
    changed.questions[0].explanation.ru += '!'
    expect(() => packProposal(entrySchema.parse(changed), ids)).toThrow('manifest')
    changed.questions[0].options[0].text.ru = 'Правда'
    expect(entrySchema.safeParse(changed).success).toBe(false)
    const invalid = structuredClone(myths)
    invalid.questions[0].options.forEach((o) => {
      o.isCorrect = false
    })
    expect(entrySchema.safeParse(invalid).success).toBe(false)
  })
})

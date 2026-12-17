import { describe, expect, it } from 'vitest'
import { answerableQuestions, silhouetteCues } from '@/content/quiz'
import { citations, entrySchema, packProposal } from '@/agents/editorialPack'
import quiz from '../../docs/editorial/quizzes/guess-the-seal.json'

describe('M1-T22 silhouette cards', () => {
  it('associates each drawing with one bilingual clue and a source in the manifest', () => {
    const entry = entrySchema.parse(quiz)
    const refs = citations(entry)
    expect(refs).toHaveLength(4)
    expect(quiz.questions.map((q) => q.cue).sort()).toEqual([...silhouetteCues].sort())
    expect(
      packProposal(
        entry,
        refs.map((_, i) => i + 1),
      ).targetCollection,
    ).toBe('quizzes')
    for (const locale of ['en', 'ru'] as const) {
      const questions = quiz.questions.map((q) => ({
        card: q.cue,
        question: q.question[locale],
        explanation: q.explanation[locale],
        sourceUrl: q.source.url,
        options: q.options.map((o) => ({ text: o.text[locale], isCorrect: o.isCorrect })),
      }))
      expect(answerableQuestions(questions)).toEqual(questions)
      const first = questions[0]
      expect(
        answerableQuestions([
          { ...first, card: 'unknown' },
          { ...first, sourceUrl: '' },
          { ...first, options: [...first.options, ...first.options] },
          { ...first, options: first.options.map((o) => ({ ...o, text: '' })) },
        ]),
      ).toEqual([])
    }
  })
  it('rejects unknown cues, duplicate translated choices and changes outside the manifest', () => {
    const changed = structuredClone(quiz)
    changed.questions[0].cue = 'unknown'
    expect(entrySchema.safeParse(changed).success).toBe(false)
    changed.questions[0].cue = 'ribbon'
    expect(() => packProposal(entrySchema.parse(changed), [1, 2, 3, 4])).toThrow('manifest')
    changed.questions[0].options[0].text.ru = changed.questions[0].options[1].text.ru.toUpperCase()
    expect(entrySchema.safeParse(changed).success).toBe(false)
  })
})

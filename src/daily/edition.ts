import { createHash } from 'node:crypto'
import type { Payload } from 'payload'
import type { Locale } from '../i18n/config'
import { translatedWhere } from '../i18n/translated'
import { factPool } from '../content/bento'
import { dayNumberUTC, pickOfDay } from '../content/factOfDay'
import { answerableQuestions, scoreQuiz, type QuizQuestion } from '../content/quiz'

export function dailyQuestions(questions: QuizQuestion[] | null | undefined) {
  return answerableQuestions(questions).filter((question) => {
    const labels = question.options?.map((option) => option.text?.trim().toLowerCase()) ?? []
    return new Set(labels).size === labels.length && scoreQuiz([question], [null]).total === 1
  })
}

// Keep the pool order aligned with the homepage. No preview sessions or locale fallback here.
// Fetch the provenance fields alongside the selected content, even on the abbreviated cards.
export async function dailyEdition(payload: Payload, locale: Locale, now: Date) {
  const common = {
    overrideAccess: false,
    draft: false,
    locale,
    fallbackLocale: false,
    pagination: false,
    depth: 0,
  } as const
  const publicOnly = { _status: { equals: 'published' } }
  const bySlug = { slug: true, aiGenerated: true, provenance: true } as const
  const [species, memes, quizzes] = await Promise.all([
    payload.find({
      ...common,
      collection: 'species',
      where: { and: [publicOnly, translatedWhere('name')] },
      sort: 'name',
      select: { ...bySlug, name: true, facts: true },
    }),
    payload.find({
      ...common,
      collection: 'content',
      where: { and: [publicOnly, translatedWhere('title'), { type: { equals: 'meme' } }] },
      sort: 'slug',
      depth: 1,
      select: { ...bySlug, title: true, coverImage: true },
    }),
    payload.find({
      ...common,
      collection: 'quizzes',
      where: { and: [publicOnly, translatedWhere('title')] },
      sort: 'slug',
      select: { ...bySlug, title: true, questions: true },
    }),
  ])
  const facts = species.docs.flatMap((row) =>
    factPool([row], locale).map((fact) => ({ ...fact, species: row })),
  )
  const fact = pickOfDay(facts, now)
  const meme = pickOfDay(memes.docs, now)
  const pool = quizzes.docs
    .map((quiz) => ({ quiz, questions: dailyQuestions(quiz.questions) }))
    .filter((entry) => entry.questions.length)
  const entry = pickOfDay(pool, now)
  const day = dayNumberUTC(now)
  // Rotate each quiz's question on its next appearance, including even-length pools.
  const challenge = entry && {
    quiz: entry.quiz,
    question: entry.questions[Math.floor(day / pool.length) % entry.questions.length],
  }
  const revision = createHash('sha256')
    .update(JSON.stringify([day, locale, challenge?.quiz.slug, challenge?.question]))
    .digest('hex')
    .slice(0, 24)
  return { day, fact, meme, challenge, revision }
}

export function dailyAnswer(
  edition: { challenge?: { question: QuizQuestion }; revision: string },
  revision: unknown,
  answer: unknown,
) {
  const { challenge } = edition
  if (
    !challenge ||
    revision !== edition.revision ||
    typeof answer !== 'string' ||
    !/^(0|[1-9]\d{0,6})$/.test(answer)
  )
    return null
  const index = Number(answer)
  if (index >= (challenge.question.options?.length ?? 0)) return null
  return scoreQuiz([challenge.question], [index]).outcomes[0]
}

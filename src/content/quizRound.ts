import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import type { Quiz } from '../payload-types'
import type { Locale } from '../i18n/config'
import { seasonEnd } from '../endpoints/leaderboard'
import { gameSigningKey } from '../games/weeklyIdentity'
import { answerableQuestions, answerParam, scoreQuiz } from './quiz'

export const playerCookie = 'sl-quiz-player'
const validity = 45 * 60 * 1000
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const sign = (value: string) => createHmac('sha256', gameSigningKey()).update(value).digest('hex')
const authentic = (provided: string, value: string) =>
  /^[0-9a-f]{64}$/.test(provided) &&
  timingSafeEqual(Buffer.from(provided), Buffer.from(sign(value)))

export function quizScope(quiz: Quiz, locale: Locale, now = new Date()) {
  if (quiz._status !== 'published' || !quiz.title?.trim()) return null
  const questions = answerableQuestions(quiz.questions)
  // Partial translations are playable as practice, but are never compared across revisions.
  if (
    !questions.length ||
    questions.length > 100 ||
    questions.length !== quiz.questions?.length ||
    questions.some((q) => (q.options?.length ?? 0) > 1000) ||
    scoreQuiz(questions, []).unscorable
  )
    return null
  const endsAt = seasonEnd(now).toISOString()
  const board = hash(
    JSON.stringify([quiz.id, quiz.slug, locale, quiz.updatedAt, endsAt, questions]),
  )
  return {
    quizId: quiz.id,
    slug: quiz.slug,
    revision: quiz.updatedAt,
    questions,
    locale,
    board,
    endsAt,
  }
}

export type QuizScope = NonNullable<ReturnType<typeof quizScope>>

export function issueRound(scope: QuizScope, now = Date.now()) {
  const stamp = now + '.' + randomBytes(16).toString('hex')
  return stamp + '.' + sign('quiz:round:' + scope.board + ':' + stamp)
}

const round = z.string().regex(/^[0-9]{13}\.[0-9a-f]{32}\.[0-9a-f]{64}$/)

export function judge(scope: QuizScope, form: URLSearchParams, now = Date.now()) {
  const ticket = round.safeParse(form.get('round'))
  if (!ticket.success) return { error: 'stale' } as const
  const [stamp, nonce, mac] = ticket.data.split('.')
  const expiry = Math.min(Number(stamp) + validity, Date.parse(scope.endsAt))
  if (
    Number(stamp) > now ||
    now >= expiry ||
    !authentic(mac, 'quiz:round:' + scope.board + ':' + stamp + '.' + nonce)
  )
    return { error: 'stale' } as const

  // Every expected key must be present exactly once. No client score, alias or player ID.
  if (form.size !== scope.questions.length + 2 || form.get('done') !== '1')
    return { error: 'incomplete' } as const
  const answers: number[] = []
  const review = new URLSearchParams({ done: '1' })
  for (const [i, q] of scope.questions.entries()) {
    const field = answerParam(i)
    const raw = form.get(field)
    if (!raw || !/^(?:0|[1-9]\d{0,2})$/.test(raw) || Number(raw) >= (q.options?.length ?? 0))
      return { error: 'incomplete' } as const
    answers.push(Number(raw))
    review.set(field, raw)
  }
  return {
    score: scoreQuiz(scope.questions, answers).correct,
    review,
    nonce: hash(ticket.data),
    expiresAt: new Date(expiry).toISOString(),
  }
}
export type JudgedRound = Extract<ReturnType<typeof judge>, { score: number }>

export function player(scope: QuizScope, cookie: string | undefined, create = false) {
  const binding = 'quiz:player:' + scope.locale + ':' + scope.endsAt + ':'
  const fields = cookie?.split('.') ?? []
  const signed =
    fields.length === 2 &&
    /^[0-9a-f]{32}$/.test(fields[0]) &&
    authentic(fields[1], binding + fields[0])
  if (!signed && !create) return null
  const id = signed ? fields[0] : randomBytes(16).toString('hex')
  return {
    key: sign('quiz:score:' + scope.board + ':' + id),
    cookie: signed ? undefined : id + '.' + sign(binding + id),
  }
}

export function aliasFor(key: string, locale: Locale) {
  const words =
    locale === 'ru'
      ? ['Тюлень', 'Морж', 'Нерпа', 'Лахтак', 'Крылатка', 'Сивуч']
      : ['Seal', 'Walrus', 'Pup', 'Flipper', 'Whiskers', 'Sea lion']
  const digest = sign('quiz:alias:' + key)
  return (
    words[parseInt(digest.slice(0, 2), 16) % words.length] +
    ' · ' +
    digest.slice(2, 10).toUpperCase()
  )
}

import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import type { ReactNode } from 'react'

import { isLocale, type Locale } from '@/i18n/config'
import { isSite, sites } from '@/site/config'
import { buildAlternates } from '@/i18n/alternates'
import { t } from '@/i18n/ui'
import { getSection } from '@/site/sections'
import { socialMetadata } from '@/site/social'
import { publicCard } from '@/site/shareCardPath'
import { findQuizBySlug, quizLocales } from '@/app/(frontend)/_components/content/getQuizzes'
import { loadQuizBoard } from '@/content/quizBoard'
import {
  QuizBoardPanel,
  RankedQuizButton,
} from '@/app/(frontend)/_components/content/QuizBoardPanel'
import { AiBadge } from '@/app/(frontend)/_components/content/AiBadge'
import { buttonClasses } from '@/app/(frontend)/_components/ui/Button'
import { cx } from '@/app/(frontend)/_components/ui/cx'
import {
  QuizCard,
  QuizExplanation,
  QuizPicture,
} from '@/app/(frontend)/_components/content/QuizCard'
import {
  answerParam,
  answerableQuestions,
  isSilhouette,
  isSubmitted,
  parseAnswers,
  scoreQuiz,
  SUBMITTED_PARAM,
  type QuizQuestion,
} from '@/content/quiz'

/**
 * Прохождение квиза (Roadmap **M1-T10**).
 *
 * Это обычная HTML-форма с `method="get"`: нативные группы radio, ответы уезжают в query,
 * результат считает сервер (`src/content/quiz.ts`). Для рейтинга M1-T28 отдельная кнопка
 * отправляет POST с билетом попытки. Переход по URL результата ничего не записывает.
 * Обе кнопки работают без клиентского JS и localStorage.
 */
type SlugParams = Promise<{ site: string; locale: string; slug: string }>
type Query = Promise<Record<string, string | string[] | undefined>>
const SLUG = 'quizzes'

export async function generateMetadata({ params }: { params: SlugParams }): Promise<Metadata> {
  const { site, locale, slug } = await params
  if (!isSite(site) || !isLocale(locale) || !getSection(site, SLUG)) return {}
  const quiz = await findQuizBySlug(locale as Locale, slug)
  if (!quiz) return {}
  return {
    title: quiz.title,
    description: quiz.description || undefined,
    ...socialMetadata({
      site,
      locale,
      title: quiz.title,
      description: quiz.description,
      path: `/${SLUG}/${slug}`,
      card: publicCard(locale, 'quizzes', quiz),
    }),
    alternates: buildAlternates(
      `/${SLUG}/${slug}`,
      locale as Locale,
      sites[site],
      await quizLocales(slug),
    ),
  }
}

export default async function QuizDetail({
  params,
  searchParams,
}: {
  params: SlugParams
  searchParams: Query
}) {
  const { site, locale: rawLocale, slug } = await params
  if (!isSite(site) || !isLocale(rawLocale) || !getSection(site, SLUG)) notFound()
  const locale = rawLocale as Locale

  const quiz = await findQuizBySlug(locale, slug)
  if (!quiz) notFound()

  const query = await searchParams
  // Показываем только те вопросы, которые в этой локали реально можно ответить (CR-01: массивы
  // `questions`/`options` не локализованы, локализованы поля внутри).
  const questions = answerableQuestions(quiz.questions)
  const answers = parseAnswers(query, questions)
  const submitted = isSubmitted(query) && questions.length > 0
  const result = submitted ? scoreQuiz(questions, answers) : null

  const section = getSection(site, SLUG)!
  const board =
    site === 'sealife' && questions.length > 0 ? await loadQuizBoard(quiz, locale, query) : null
  const standings = board && <QuizBoardPanel board={board} locale={locale} slug={slug} />

  return (
    <div className="mx-auto max-w-3xl px-5 py-10">
      <Link
        href={`/${locale}/${SLUG}`}
        className="inline-flex min-h-6 items-center font-mono text-xs text-muted hover:text-link"
      >
        ← {section.title[locale]}
      </Link>

      <h1 className="mt-3 text-4xl">{quiz.title}</h1>
      <AiBadge locale={locale} provenance={quiz.provenance} aiGenerated={quiz.aiGenerated} />
      {quiz.description && <p className="mt-6 text-xl text-muted">{quiz.description}</p>}

      {board && (
        <a
          href="#quiz-board"
          className="mt-3 inline-flex min-h-8 items-center gap-2 text-link underline underline-offset-2"
        >
          {locale === 'ru' ? 'Рейтинг недели' : 'Weekly leaderboard'}{' '}
          <span aria-hidden="true">↓</span>
        </a>
      )}

      {questions.length === 0 ? (
        /*
         * Заголовок переведён (иначе документ не прошёл бы гейт), а вопросы в этой локали ещё нет.
         * Пустая форма была бы хуже честной строки, а 404 — неправдой: квиз существует.
         */
        <p className="mt-8 rounded-card border border-border-cool bg-surface-info p-6 text-text">
          {t(locale, 'quizNoQuestions')}
        </p>
      ) : result ? (
        <Result locale={locale} questions={questions} result={result} slug={slug}>
          {standings}
        </Result>
      ) : (
        <>
          <Questions locale={locale} questions={questions}>
            {board && <RankedQuizButton board={board} locale={locale} slug={slug} />}
          </Questions>
          {standings}
        </>
      )}
    </div>
  )
}

/** Вопросы формой. `fieldset`/`legend` — нативная семантика группы radio, не самодельная. */
function Questions({
  locale,
  questions,
  children,
}: {
  locale: Locale
  questions: QuizQuestion[]
  children: ReactNode
}) {
  return (
    <form method="get" id="quiz-questions" className="mt-8 scroll-mt-24">
      {/* Маркер отправки: без него прямая ссылка на квиз показывала бы результат, ничего не спросив. */}
      <input type="hidden" name={SUBMITTED_PARAM} value="1" />
      <ol className="space-y-6">
        {questions.map((q, qi) => (
          <li key={qi}>
            {q.card === 'myth' || isSilhouette(q.card) ? (
              <QuizCard locale={locale} question={q} index={qi} />
            ) : (
              <fieldset className="rounded-card border border-border bg-surface p-6">
                <legend className="px-1 text-xl text-heading-sub">{q.question}</legend>
                <div className="mt-3 space-y-2">
                  {(q.options ?? []).map((o, oi) => {
                    const id = `q${qi}-o${oi}`
                    return (
                      <div key={oi} className="flex items-start gap-3">
                        <input
                          type="radio"
                          id={id}
                          name={answerParam(qi)}
                          value={oi}
                          className="mt-1.5 h-4 w-4 shrink-0 accent-primary"
                        />
                        {/*
                          `flex-1` — метка занимает ВСЮ строку, а не только ширину слов: кликается
                          любое место строки, а не пять букв. Плюс `min-h-6` держит высоту цели
                          ≥24px (WCAG 2.2 §2.5.8).
                        */}
                        <label
                          htmlFor={id}
                          className="flex min-h-6 flex-1 cursor-pointer items-center"
                        >
                          {o.text}
                        </label>
                      </div>
                    )
                  })}
                </div>
              </fieldset>
            )}
          </li>
        ))}
      </ol>
      <button type="submit" className={buttonClasses('primary', 'lg', 'mt-8')}>
        {t(locale, 'quizSubmit')}
      </button>
      {children}
    </form>
  )
}

/** Результат: счёт + разбор по вопросам с объяснениями. */
function Result({
  locale,
  questions,
  result,
  slug,
  children,
}: {
  locale: Locale
  questions: QuizQuestion[]
  result: NonNullable<ReturnType<typeof scoreQuiz>>
  slug: string
  children: ReactNode
}) {
  return (
    <div className="mt-8">
      <div className="rounded-card border border-border-cool bg-surface-info p-6">
        <p className="font-mono text-xs uppercase tracking-wide text-muted">
          {t(locale, 'quizResult')}
        </p>
        <p className="mt-2 text-3xl text-heading">
          {result.correct} / {result.total}
        </p>
        {result.unscorable > 0 && (
          // Честно говорим, что часть вопросов не оценивалась, вместо тихого занижения результата.
          <p className="mt-2 text-sm text-muted">
            {t(locale, 'quizUnscorable')}: {result.unscorable}
          </p>
        )}
      </div>

      {children}
      <ol className="mt-6 space-y-4">
        {questions.map((q, qi) => {
          const o = result.outcomes[qi]
          const options = q.options ?? []
          return (
            <li key={qi} className="rounded-card border border-border bg-surface p-6">
              <QuizPicture question={q} />
              <p className="text-xl text-heading-sub">{q.question}</p>
              <ul className="mt-3 space-y-1">
                {options.map((opt, oi) => {
                  const chosen = o.chosen === oi
                  const correct = o.correct.includes(oi)
                  return (
                    <li
                      key={oi}
                      className={cx('flex items-start gap-2', correct ? 'text-text' : 'text-muted')}
                    >
                      {/*
                        Цвет не единственный носитель смысла (WCAG 2.2 AA): у каждой строки есть
                        текстовая пометка, разница читается и в ч/б.
                        Фиксированная ширина колонки — чтобы варианты выстроились столбцом:
                        подписи разной длины иначе сдвигают текст ответов и разбор читается рвано.
                      */}
                      <span className="w-28 shrink-0 pt-1 font-mono text-xs uppercase tracking-wide">
                        {correct ? t(locale, 'quizCorrect') : chosen ? t(locale, 'quizYours') : '·'}
                      </span>
                      <span className={cx('min-w-0 wrap-anywhere', correct && 'font-semibold')}>
                        {opt.text}
                      </span>
                    </li>
                  )
                })}
              </ul>
              {o.chosen === null && !o.unscorable && (
                <p className="mt-3 text-sm text-muted">{t(locale, 'quizUnanswered')}</p>
              )}
              {o.unscorable && (
                <p className="mt-3 text-sm text-muted">{t(locale, 'quizUnscorable')}</p>
              )}
              <QuizExplanation locale={locale} question={q} />
            </li>
          )
        })}
      </ol>

      {/* Чистый URL сбрасывает ответы. Недельный рекорд при этом сохраняется. */}
      <Link href={`/${locale}/${SLUG}/${slug}`} className={buttonClasses('ghost', 'lg', 'mt-8')}>
        {t(locale, 'quizRetry')}
      </Link>
    </div>
  )
}

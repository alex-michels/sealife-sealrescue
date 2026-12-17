import type { Locale } from '@/i18n/config'
import { QuizSilhouette } from './QuizSilhouette'
import { isSilhouette, answerParam, quizReference, type QuizQuestion } from '@/content/quiz'

const copy = {
  en: {
    myth: 'Myth or fact?',
    species: 'Which seal is it?',
    answer: 'See the explanation',
    source: 'Source',
  },
  ru: {
    myth: 'Миф или правда?',
    species: 'Угадай вид',
    answer: 'Посмотреть объяснение',
    source: 'Источник',
  },
}

type Props = { locale: Locale; question: QuizQuestion }

export function QuizPicture({ question }: { question: QuizQuestion }) {
  if (!isSilhouette(question.card)) return null
  return (
    <div className="mb-4 rounded-card bg-surface-info p-2">
      <QuizSilhouette cue={question.card} />
    </div>
  )
}

export function QuizExplanation({ locale, question }: Props) {
  const reference = quizReference(question.sourceUrl)
  if (!question.explanation) return null
  return (
    <div className="mt-3 space-y-2">
      <p className="text-muted">{question.explanation}</p>
      {reference && (
        <a
          className="inline-flex min-h-6 items-center wrap-anywhere text-sm text-link underline underline-offset-2"
          href={reference.href}
          rel="noreferrer"
        >
          {copy[locale].source} · {reference.hostname}
        </a>
      )}
    </div>
  )
}

/** Native controls keep both the inline explanation and the final GET result usable without JS. */
export function QuizCard({ locale, question, index }: Props & { index: number }) {
  const labels = copy[locale]
  const correct = question.options?.find((option) => option.isCorrect)
  return (
    <fieldset className="group min-w-0 rounded-card border border-border bg-surface p-4 sm:p-6">
      <legend className="px-2 font-mono text-sm text-heading">
        {String(index + 1).padStart(2, '0')} ·{' '}
        {isSilhouette(question.card) ? labels.species : labels.myth}
      </legend>
      <QuizPicture question={question} />
      <p id={`claim-${index}`} className="text-xl font-medium text-heading">
        {question.question}
      </p>
      <div
        className={
          isSilhouette(question.card)
            ? 'mt-4 grid gap-2 sm:grid-cols-2'
            : 'mt-4 flex flex-wrap gap-2'
        }
      >
        {question.options?.map((option, i) => (
          <label
            key={i}
            className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-btn border border-border px-4 py-2 has-checked:border-primary has-checked:bg-surface-info has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-critical"
          >
            <input
              type="radio"
              name={answerParam(index)}
              value={i}
              aria-describedby={`claim-${index}`}
              className="h-4 w-4 shrink-0 accent-primary"
            />
            {option.text}
          </label>
        ))}
      </div>
      <details className="mt-4 hidden group-has-checked:block">
        <summary className="min-h-8 cursor-pointer text-link underline underline-offset-2">
          {labels.answer}
        </summary>
        <div className="mt-2 rounded-card bg-surface-info p-4">
          <strong className="text-heading">{correct?.text}</strong>
          <QuizExplanation locale={locale} question={question} />
        </div>
      </details>
    </fieldset>
  )
}

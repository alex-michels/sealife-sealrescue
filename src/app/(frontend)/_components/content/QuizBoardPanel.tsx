import type { Locale } from '@/i18n/config'
import type { QuizBoard } from '@/content/quizBoard'
import { buttonClasses } from '../ui/Button'

const copy = {
  en: {
    title: 'Weekly leaderboard',
    optIn: 'Want to join the leaderboard?',
    rules:
      'Answer every question. The top 10 appear under generated aliases. We keep your best score for this version of the quiz in English.',
    cookie:
      'The sl-quiz-player cookie links your attempts in this browser until Monday at 00:00 UTC.',
    submit: 'Join the leaderboard',
    ends: 'This round ends on',
    empty: 'No scores yet this week.',
    best: 'Your weekly best',
    you: 'You',
    rank: 'Rank',
    player: 'Player',
    score: 'Score',
    remove: 'Remove my score',
    scope: 'This removes your entry for this quiz in English. Your weekly cookie stays in place.',
    confirm: 'Confirm removal',
    retry: 'Back to the questions',
    unavailable: 'The leaderboard is unavailable. You can still check your answers.',
    incomplete: 'Answer every question to enter the leaderboard.',
    limited: 'Too many attempts. Please wait a minute and try again.',
    stale: 'This attempt has expired or the quiz has changed. Start again to join.',
  },
  ru: {
    title: 'Рейтинг недели',
    optIn: 'Попробуете попасть в рейтинг?',
    rules:
      'Ответьте на все вопросы. В десятке лидеров видны только псевдонимы и баллы. Учитывается ваш лучший результат в этой версии квиза на русском языке.',
    cookie: 'Cookie sl-quiz-player связывает попытки в этом браузере до понедельника, 00:00 UTC.',
    submit: 'Войти в рейтинг',
    ends: 'До',
    empty: 'На этой неделе здесь ещё нет результатов.',
    best: 'Ваш рекорд недели',
    you: 'Вы',
    rank: 'Место',
    player: 'Игрок',
    score: 'Счёт',
    remove: 'Удалить мой результат',
    scope:
      'Удалится только ваша запись в этом квизе на русском языке. Cookie останется до конца недели.',
    confirm: 'Подтвердить удаление',
    retry: 'Вернуться к вопросам',
    unavailable: 'Рейтинг пока недоступен. Ответы по-прежнему можно проверить.',
    incomplete: 'Чтобы попасть в рейтинг, ответьте на все вопросы.',
    limited: 'Слишком много попыток. Подождите минуту и попробуйте снова.',
    stale: 'Время попытки вышло или квиз изменился. Для участия начните заново.',
  },
}

type Props = { board: QuizBoard; locale: Locale; slug: string }

const ranking = (locale: Locale, slug: string) =>
  `/${locale}/quizzes/${encodeURIComponent(slug)}/ranking`

/** Only this submitter overrides the native GET. The button's value is absent on a normal check. */
export function RankedQuizButton({ board, locale, slug }: Props) {
  if (!board.round || board.error === 'unavailable') return null
  const t = copy[locale]
  return (
    <div className="mt-6 rounded-card border border-border-cool bg-surface p-4 sm:p-6">
      <h2 className="text-xl">{t.optIn}</h2>
      <p className="mt-2 text-sm" id="quiz-rules">
        {t.rules}
      </p>
      <p className="mt-2 text-sm text-muted" id="quiz-cookie">
        {t.cookie}
      </p>
      <button
        name="round"
        value={board.round}
        formMethod="post"
        formAction={ranking(locale, slug)}
        aria-describedby="quiz-rules quiz-cookie"
        className={buttonClasses('ghost', 'md', 'mt-4 max-w-full border-primary')}
      >
        {t.submit}
      </button>
    </div>
  )
}

/** A read-only weekly board. Deletion requires a separate, explicit POST. */
export function QuizBoardPanel({ board, locale, slug }: Props) {
  const t = copy[locale]
  const { top, mine, endsAt, error } = board
  const end =
    endsAt &&
    new Intl.DateTimeFormat(locale === 'ru' ? 'ru-RU' : 'en-GB', {
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    }).format(new Date(endsAt))

  return (
    <section
      className="mt-6 scroll-mt-24 rounded-card border border-border-cool bg-surface p-4 sm:p-6"
      id="quiz-board"
      tabIndex={-1}
      aria-labelledby="quiz-board-title"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="quiz-board-title" className="text-xl">
          {t.title}
        </h2>
        {end && (
          <p className="text-sm text-muted">
            {t.ends} <time dateTime={endsAt}>{end} · 00:00 UTC</time>
          </p>
        )}
      </div>
      {error && (
        <div className="mt-4 rounded-card border border-border-cool bg-surface-info px-4 py-3 text-sm">
          <p role="alert">{t[error]}</p>
          <a
            href={`/${locale}/quizzes/${encodeURIComponent(slug)}#quiz-questions`}
            className="mt-1 inline-flex min-h-8 items-center text-link underline underline-offset-2"
          >
            {t.retry}
          </a>
        </div>
      )}
      {error !== 'unavailable' && (
        <>
          {mine && (
            <div className="mt-4 rounded-card bg-surface-info p-4">
              <h3 className="text-base text-heading">{t.best}</h3>
              <p className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <strong className="wrap-anywhere">
                  #{mine.rank} · {mine.alias}
                </strong>
                <span className="font-mono">
                  {mine.score} / {board.total}
                </span>
              </p>
              <details className="mt-2 text-sm">
                <summary className="min-h-8 cursor-pointer py-1 text-link underline underline-offset-2">
                  {t.remove}
                </summary>
                <form method="post" action={ranking(locale, slug)}>
                  <p id="quiz-removal">{t.scope}</p>
                  <button
                    type="submit"
                    name="remove"
                    value="1"
                    aria-describedby="quiz-removal"
                    className={buttonClasses('ghost', 'md', 'mt-3 max-w-full border-primary')}
                  >
                    {t.confirm}
                  </button>
                </form>
              </details>
            </div>
          )}
          {top.length === 0 ? (
            <p className="mt-3 text-muted">{t.empty}</p>
          ) : (
            <table className="mt-4 w-full table-fixed text-left text-sm">
              <caption className="sr-only">{t.title}</caption>
              <thead className="text-muted">
                <tr>
                  <th scope="col" className="w-14 py-2">
                    {t.rank}
                  </th>
                  <th scope="col">{t.player}</th>
                  <th scope="col" className="w-16 text-right">
                    {t.score}
                  </th>
                </tr>
              </thead>
              <tbody>
                {top.map((row, i) => (
                  <tr
                    key={i}
                    className={
                      row.mine ? 'border-t border-border bg-surface-info' : 'border-t border-border'
                    }
                  >
                    <td className="py-3 font-mono">{row.rank}</td>
                    <th scope="row" className="pr-1 font-medium wrap-anywhere">
                      {row.alias}
                      {row.mine && <strong> · {t.you}</strong>}
                    </th>
                    <td className="text-right font-mono">
                      {row.score} / {board.total}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  )
}

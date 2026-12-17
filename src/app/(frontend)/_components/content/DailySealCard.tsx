import Link from 'next/link'
import { cookies } from 'next/headers'
import { getPayload } from 'payload'
import config from '@payload-config'
import type { Locale } from '@/i18n/config'
import { t } from '@/i18n/ui'
import { realCover } from '@/content/bento'
import { dailyCopy } from '@/daily/copy'
import { dailyAnswer, dailyEdition } from '@/daily/edition'
import { DAILY_COOKIE, dailyId, dailyToken } from '@/daily/identity'
import { currentStreak } from '@/daily/streak'
import { Button, buttonClasses } from '../ui/Button'
import type { SearchParams } from '../sections/section'
import { ErrorBlock } from '../ui/ErrorBlock'
import { AiBadge } from './AiBadge'
import { Cover } from './Cover'
import { FactOfDay } from './FactOfDay'
import { QuizExplanation, QuizPicture } from './QuizCard'

const link = 'inline-flex min-h-8 items-center text-link underline underline-offset-2'

async function readToday(locale: Locale) {
  const payload = await getPayload({ config })
  const now = new Date()
  const edition = await dailyEdition(payload, locale, now)
  const id = dailyId('cookie', (await cookies()).get(DAILY_COOKIE)?.value, now)
  const streak = id ? await currentStreak(payload, id, edition.day).catch(() => null) : null
  return { edition, enrolled: Boolean(id), streak, now }
}

export async function DailySealCard({
  locale,
  query,
}: {
  locale: Locale
  query: Awaited<SearchParams>
}) {
  const copy = dailyCopy[locale]
  const url = '/' + locale + '/daily'
  const state = await readToday(locale).catch(() => null)
  if (!state)
    return (
      <ErrorBlock
        site="sealife"
        locale={locale}
        action={
          <a className={buttonClasses('primary')} href={url}>
            {copy.refresh}
          </a>
        }
      />
    )

  const { edition, enrolled, streak, now } = state
  const { fact, meme, challenge, revision } = edition
  const result = dailyAnswer(edition, query.revision, query.answer)
  const image = realCover(meme?.coverImage)
  const unavailable = enrolled && !streak
  const warning =
    unavailable || query.notice === 'failed'
      ? copy.failed
      : query.notice === 'slow'
        ? copy.slow
        : query.notice === 'stale' || (query.answer !== undefined && !result)
          ? copy.updated
          : null
  const date = now.toISOString().slice(0, 10)
  return (
    <div className="min-w-0 wrap-anywhere">
      <time dateTime={date} className="mt-4 block font-mono text-sm text-muted">
        {new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(now)}
      </time>
      {fact ? (
        <>
          <FactOfDay
            locale={locale}
            fact={fact.fact}
            speciesName={fact.name}
            speciesHref={fact.href}
          />
          <AiBadge
            locale={locale}
            provenance={fact.species.provenance}
            aiGenerated={fact.species.aiGenerated}
          />
        </>
      ) : (
        <p className="mt-6 rounded-card bg-surface-info p-5">
          {t(locale, 'bentoFactEmpty')}{' '}
          <Link className={link} href={`/${locale}/species`}>
            {t(locale, 'speciesHub')}
          </Link>
        </p>
      )}

      <section className="mt-6 rounded-card border border-border bg-surface p-5">
        <h2 className="text-xl">{t(locale, 'memeOfDay')}</h2>
        {meme ? (
          <>
            <Link
              href={`/${locale}/${meme.slug}`}
              className="mt-3 block text-lg text-link underline underline-offset-2"
            >
              {image && (
                <Cover
                  image={image}
                  altFallback={meme.title}
                  fit="natural"
                  className="mb-3 max-w-lg rounded-btn"
                />
              )}
              {meme.title}
            </Link>
            <AiBadge locale={locale} provenance={meme.provenance} aiGenerated={meme.aiGenerated} />
          </>
        ) : (
          <p className="mt-2">{t(locale, 'bentoMemeEmpty')}</p>
        )}
      </section>

      <section
        className="mt-6 scroll-mt-24 rounded-card border border-border bg-surface p-5"
        id="question"
      >
        <h2 className="text-xl">{copy.question}</h2>
        {challenge ? (
          <>
            <Link className={link} href={`/${locale}/quizzes/${challenge.quiz.slug}`}>
              {challenge.quiz.title}
            </Link>
            <div className="mt-3">
              <QuizPicture question={challenge.question} />
            </div>
            {result ? (
              <>
                <p className="text-lg">{challenge.question.question}</p>
                <div role="status" className="mt-4 rounded-btn bg-surface-info p-4">
                  <strong className="text-heading">
                    {result.isRight ? copy.correct : copy.missed}
                  </strong>
                  <p>
                    {copy.chosen} · {challenge.question.options?.[result.chosen!]?.text}
                  </p>
                  {!result.isRight && (
                    <p>
                      {copy.right} · {challenge.question.options?.[result.correct[0]]?.text}
                    </p>
                  )}
                  <QuizExplanation locale={locale} question={challenge.question} />
                </div>
                <Link className={link} href={url + '#question'}>
                  {copy.retry}
                </Link>
              </>
            ) : (
              <form action={url + '#question'} method="get">
                <input type="hidden" name="revision" value={revision} />
                <fieldset className="min-w-0 space-y-2">
                  <legend className="mb-2 text-lg font-semibold">
                    {challenge.question.question}
                  </legend>
                  {challenge.question.options?.map((option, i) => (
                    <label
                      key={i}
                      className="flex min-h-11 cursor-pointer items-center gap-3 rounded-btn border border-border p-3 has-checked:bg-surface-info has-focus-visible:outline-2 has-focus-visible:outline-critical"
                    >
                      <input
                        type="radio"
                        name="answer"
                        value={i}
                        required
                        className="size-4 shrink-0 accent-primary"
                      />
                      {option.text}
                    </label>
                  ))}
                </fieldset>
                <Button type="submit" className="mt-4">
                  {copy.check}
                </Button>
              </form>
            )}
            <AiBadge
              locale={locale}
              provenance={challenge.quiz.provenance}
              aiGenerated={challenge.quiz.aiGenerated}
            />
          </>
        ) : (
          <p className="mt-2">
            {copy.questionEmpty}{' '}
            <Link className={link} href={`/${locale}/quizzes`}>
              {copy.quizzes}
            </Link>
          </p>
        )}
      </section>

      <section id="streak" className="mt-6 scroll-mt-24 space-y-3 rounded-card bg-surface-info p-5">
        <h2 className="text-xl">
          {copy.streak} · {streak?.days ?? 0}
        </h2>
        {warning && (
          <p role="alert">
            {warning}{' '}
            <a className={link} href={url}>
              {copy.refresh}
            </a>
          </p>
        )}
        {streak?.today ? (
          <p role="status">{copy.today}</p>
        ) : (
          <p>{enrolled ? copy.next : copy.private}</p>
        )}
        <p id="daily-memory" className="text-sm">
          {copy.info}
        </p>
        <div className="flex flex-wrap gap-3">
          {result && !streak?.today && !unavailable && (
            <form method="post" action={url + '/streak'}>
              <input type="hidden" name="action" value={enrolled ? 'continue' : 'start'} />
              <input type="hidden" name="revision" value={revision} />
              <input type="hidden" name="answer" value={result.chosen!} />
              {!enrolled && <input type="hidden" name="ticket" value={dailyToken('start', now)} />}
              <Button type="submit" aria-describedby="daily-memory">
                {enrolled ? copy.save : copy.start}
              </Button>
            </form>
          )}
          {enrolled && (
            <form method="post" action={url + '/streak'}>
              <input type="hidden" name="action" value="forget" />
              <Button type="submit" variant="ghost">
                {copy.forget}
              </Button>
            </form>
          )}
        </div>
      </section>
    </div>
  )
}

import type { Locale } from '@/i18n/config'
import { fundingProgress, type FundingReport } from '@/support/funding'

const labels = {
  ru: {
    title: 'Цели проекта',
    method:
      'Оператор сверяет поступления с выписками. Показаны подтверждённые суммы после комиссий и возвратов в валюте каждой цели. Данные обновляются вручную.',
    date: 'Сверено на',
    hosting: 'Сервер и хранение файлов',
    editorial: 'Подготовка статей',
    education: 'Учебные материалы',
    of: 'из',
    extra: 'Сверх цели',
    done: 'Цель достигнута',
  },
  en: {
    title: 'Project goals',
    method:
      'The operator reconciles payments with statements. Each goal shows confirmed funds after fees and refunds in its own currency. Figures are updated manually.',
    date: 'Reconciled on',
    hosting: 'Hosting and file storage',
    editorial: 'Editorial work',
    education: 'Learning materials',
    of: 'of',
    extra: 'Above target',
    done: 'Goal reached',
  },
}

export function FundingGoals({ report, locale }: { report: FundingReport | null; locale: Locale }) {
  if (!report) return null
  const copy = labels[locale]
  const date = new Intl.DateTimeFormat(locale === 'ru' ? 'ru-RU' : 'en-GB', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(report.asOf + 'T00:00:00Z'))
  return (
    <section className="my-8" aria-labelledby="funding-goals">
      <h2 id="funding-goals" className="text-2xl">
        {copy.title}
      </h2>
      <p className="mt-2 text-sm">{copy.method}</p>
      <p className="mt-2 text-sm text-muted">
        {copy.date} <time dateTime={report.asOf}>{date}</time>
      </p>
      <ul className="mt-4 grid gap-4">
        {report.goals.map((goal) => {
          const { capped, percent, received, target, excess } = fundingProgress(goal, locale)
          const caption = 'goal-' + goal.purpose
          const description = caption + '-total'
          return (
            <li
              key={caption}
              className="min-w-0 rounded-card border border-border-cool bg-surface-info p-4"
            >
              <h3 className="text-xl" id={caption}>
                {copy[goal.purpose]}
              </h3>
              <p className="mt-2 wrap-anywhere tabular-nums" id={description}>
                {received} {copy.of} {target} · {percent}%
              </p>
              <progress
                aria-labelledby={caption}
                aria-describedby={description}
                className="h-4 w-full accent-primary"
                max={goal.targetMinor}
                value={capped}
              >
                {percent}%
              </progress>
              {percent === 100 && <p className="mt-1 font-semibold text-primary">{copy.done}</p>}
              {excess && (
                <p className="wrap-anywhere">
                  {copy.extra} · {excess}
                </p>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

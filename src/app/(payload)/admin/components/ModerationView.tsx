import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { AdminViewServerProps, PayloadRequest } from 'payload'
import { Suspense } from 'react'
import { z } from 'zod'
import type { Locale } from '@/i18n/config'
import { publicLocation, reviewKind } from '@/report/location'
import { validMessage } from '@/report/fields'
import { ModerationActions } from './ModerationActions'

const route = '/admin/moderation'
const historyUrl = `${route}?view=history`
const statuses = ['pending', 'approved', 'rejected'] as const
type Status = (typeof statuses)[number]
const positiveInt = z
  .string()
  .regex(/^[1-9]\d{0,9}$/)
  .transform(Number)
  .pipe(z.int32().positive())

const copy = {
  en: {
    title: 'Moderation',
    warning: 'Decisions are internal. Approving a submission does not publish it.',
    pending: 'Pending',
    approved: 'Approved',
    rejected: 'Rejected',
    history: 'History',
    viewHistory: 'View history',
    historyTitle: 'Moderation history',
    submission: 'Submission',
    meme_caption: 'Meme caption',
    correction: 'Correction',
    new_center: 'New center',
    report: 'Report',
    notice: 'Content report',
    appeal: 'Appeal',
    other: 'Other',
    hidden: 'Text hidden. Open the submission to review it.',
    submitted: 'Submitted',
    reopened: 'Reopened',
    edited: 'Edited',
    deleted: 'Deleted',
    when: 'Date and time',
    actor: 'Staff ID',
    action: 'Action',
    before: 'Previous status',
    after: 'New status',
    loading: 'Loading…',
    empty: 'No submissions on this page.',
    emptyHistory: 'No events on this page.',
    error: 'Could not load moderation data.',
    retry: 'Try again',
    page: 'Page',
    previous: 'Previous page',
    next: 'Next page',
  },
  ru: {
    title: 'Модерация',
    warning: 'Решение сохраняется внутри редакции. Одобрение не публикует обращение.',
    pending: 'На проверке',
    approved: 'Одобрено',
    rejected: 'Отклонено',
    history: 'Журнал',
    viewHistory: 'История обращения',
    historyTitle: 'Журнал модерации',
    submission: 'Обращение',
    meme_caption: 'Подпись к мему',
    correction: 'Правка',
    new_center: 'Новый центр',
    report: 'Жалоба',
    notice: 'Жалоба на материал',
    appeal: 'Обжалование',
    other: 'Другое',
    hidden: 'Текст скрыт. Откройте карточку обращения для проверки.',
    submitted: 'Получено',
    reopened: 'Возвращено на проверку',
    edited: 'Изменено',
    deleted: 'Удалено',
    when: 'Дата и время',
    actor: 'ID сотрудника',
    action: 'Действие',
    before: 'Прежний статус',
    after: 'Новый статус',
    loading: 'Загрузка…',
    empty: 'На этой странице нет обращений.',
    emptyHistory: 'На этой странице нет событий.',
    error: 'Не удалось загрузить данные модерации.',
    retry: 'Повторить',
    page: 'Страница',
    previous: 'Предыдущая страница',
    next: 'Следующая страница',
  },
}

type ListProps = { req: PayloadRequest; language: Locale; page: number; url: string }

function options(req: PayloadRequest, page: number) {
  return {
    req,
    user: req.user,
    overrideAccess: false,
    depth: 0,
    sort: ['-createdAt', '-id'],
    limit: 10,
    page,
  }
}

function Timestamp({ value, language }: { value: string; language: Locale }) {
  const date = new Date(value)
  return <time dateTime={value}>{date.toLocaleString(language, { timeZone: 'UTC' })} UTC</time>
}

const links = { display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center' } as const
const linkStyle = { paddingBlock: '0.5rem' }

function Pagination({ language, page, url, total }: Omit<ListProps, 'req'> & { total: number }) {
  const t = copy[language]
  if (total < 2 && page === 1) return null
  return (
    <nav aria-label={t.page} style={links}>
      {page > 1 && (
        <Link
          href={`${url}&page=${Math.max(1, Math.min(page - 1, total))}`}
          prefetch={false}
          style={linkStyle}
        >
          {t.previous}
        </Link>
      )}
      {page <= total && (
        <span>
          {t.page} {page} / {total}
        </span>
      )}
      {page < total && (
        <Link href={`${url}&page=${page + 1}`} prefetch={false} style={linkStyle}>
          {t.next}
        </Link>
      )}
    </nav>
  )
}

function LoadError({ language, url, page }: Omit<ListProps, 'req'>) {
  const t = copy[language]
  return (
    <p role="alert">
      {t.error} <a href={`${url}&page=${page}`}>{t.retry}</a>
    </p>
  )
}

async function Queue({ req, language, page, url, status }: ListProps & { status: Status }) {
  const t = copy[language]
  const result = await req.payload
    .find({
      ...options(req, page),
      collection: 'user-submissions',
      where: { status: { equals: status } },
      select: {
        submissionType: true,
        relatedCollection: true,
        relatedId: true,
        content: true,
        createdAt: true,
        updatedAt: true,
      },
    })
    .catch(() => null)
  if (!result) return <LoadError language={language} url={url} page={page} />
  return (
    <>
      {!result.docs.length && <p role="status">{t.empty}</p>}
      {result.docs.map(
        ({ id, submissionType, relatedCollection, relatedId, content, createdAt, updatedAt }) => (
          <article
            key={id}
            aria-labelledby={`submission-${id}`}
            style={{ borderTop: '1px solid var(--theme-border-color)', paddingBlock: '1rem' }}
          >
            <div style={links}>
              <h2 id={`submission-${id}`} style={{ margin: 0, fontSize: '1.15rem' }}>
                <Link
                  href={`/admin/collections/user-submissions/${id}`}
                  prefetch={false}
                  style={linkStyle}
                >
                  {t.submission} #{id}
                </Link>
              </h2>
              <span>{t[reviewKind(relatedCollection) ?? submissionType]}</span>
              {reviewKind(relatedCollection) && publicLocation(relatedId) && (
                <span style={{ overflowWrap: 'anywhere' }}>{relatedId}</span>
              )}
              <Timestamp value={createdAt} language={language} />
              <Link href={`${historyUrl}&submissionId=${id}`} prefetch={false} style={linkStyle}>
                {t.viewHistory}
              </Link>
            </div>
            {/* Legacy and staff-created rows can predate validation on the public form. */}
            <p dir="auto" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {validMessage(content) ? content : t.hidden}
            </p>
            <ModerationActions
              key={updatedAt}
              language={language}
              id={id}
              status={status}
              expectedUpdatedAt={updatedAt}
            />
          </article>
        ),
      )}
      <Pagination language={language} url={url} page={page} total={result.totalPages} />
    </>
  )
}

async function History({
  req,
  language,
  page,
  url,
  submissionId,
}: ListProps & { submissionId?: number }) {
  const t = copy[language]
  // Query the event snapshot directly so a deleted submission is still auditable.
  const result = await req.payload
    .find({
      ...options(req, page),
      collection: 'moderation-events',
      where: submissionId ? { submissionId: { equals: submissionId } } : undefined,
      select: {
        submissionId: true,
        actorId: true,
        action: true,
        previousStatus: true,
        nextStatus: true,
        createdAt: true,
      },
    })
    .catch(() => null)
  if (!result) return <LoadError language={language} url={url} page={page} />
  return (
    <>
      <h2>
        {t.historyTitle}
        {submissionId && ` · ${t.submission} #${submissionId}`}
      </h2>
      {!result.docs.length ? (
        <p role="status">{t.emptyHistory}</p>
      ) : (
        <div className="table" style={{ overflowX: 'auto' }}>
          <table aria-label={t.historyTitle}>
            <thead>
              <tr>
                <th scope="col">{t.when}</th>
                <th scope="col">{t.submission}</th>
                <th scope="col">{t.action}</th>
                <th scope="col">{t.before}</th>
                <th scope="col">{t.after}</th>
                <th scope="col">{t.actor}</th>
              </tr>
            </thead>
            <tbody>
              {result.docs.map((event) => (
                <tr key={event.id}>
                  <td>
                    <Timestamp value={event.createdAt} language={language} />
                  </td>
                  <th scope="row">
                    <Link
                      href={`${historyUrl}&submissionId=${event.submissionId}`}
                      prefetch={false}
                      style={linkStyle}
                    >
                      #{event.submissionId}
                    </Link>
                  </th>
                  <td>{t[event.action]}</td>
                  <td>{event.previousStatus ? t[event.previousStatus] : '—'}</td>
                  <td>{event.nextStatus ? t[event.nextStatus] : '—'}</td>
                  <td>{event.actorId ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination language={language} url={url} page={page} total={result.totalPages} />
    </>
  )
}

export async function ModerationView(props: AdminViewServerProps) {
  const { req, visibleEntities } = props.initPageResult
  if (!req.user || !['admin', 'editor'].includes(req.user.role)) notFound()
  const language: Locale = req.i18n.language === 'ru' ? 'ru' : 'en'
  const t = copy[language]
  const query = props.searchParams
  const history = query?.view === 'history'
  const status = statuses.find((value) => value === query?.status) ?? 'pending'
  const page = positiveInt.safeParse(query?.page).data ?? 1
  const submissionId = positiveInt.safeParse(query?.submissionId).data
  if (history && query?.submissionId !== undefined && !submissionId) notFound()
  const url = history
    ? historyUrl + (submissionId ? `&submissionId=${submissionId}` : '')
    : `${route}?status=${status}`

  return (
    <DefaultTemplate {...props} req={req} visibleEntities={visibleEntities}>
      <Gutter>
        <h1>{t.title}</h1>
        <p>{t.warning}</p>
        <nav aria-label={t.title} style={links}>
          {([...statuses, 'history'] as const).map((value) => {
            const active = history ? value === 'history' : value === status
            return (
              <Link
                key={value}
                href={value === 'history' ? historyUrl : `${route}?status=${value}`}
                aria-current={active ? 'page' : undefined}
                prefetch={false}
                style={linkStyle}
              >
                {active ? <strong>{t[value]}</strong> : t[value]}
              </Link>
            )
          })}
        </nav>
        <Suspense key={`${url}&page=${page}`} fallback={<p role="status">{t.loading}</p>}>
          {history ? (
            <History
              req={req}
              language={language}
              page={page}
              url={url}
              submissionId={submissionId}
            />
          ) : (
            <Queue req={req} language={language} page={page} url={url} status={status} />
          )}
        </Suspense>
      </Gutter>
    </DefaultTemplate>
  )
}

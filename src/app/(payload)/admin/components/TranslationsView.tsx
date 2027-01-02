import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import type { AdminViewServerProps, PayloadRequest } from 'payload'
import { z } from 'zod'
import type { Locale } from '@/i18n/config'
import { translationCollections, type TranslationCollection } from '@/content/translationDiff'
import { listTranslations, readTranslation, translationStates } from '@/admin/translationReader'
import { TranslationComparison } from './TranslationComparison'

const labels = {
  en: {
    title: 'Translations',
    content: 'Articles, news and memes',
    species: 'Species',
    quizzes: 'Quizzes',
    games: 'Games',
    'rescue-centers': 'Rescue centers',
    state: 'Translation status',
    all: 'All',
    stale: 'Out of date',
    review: 'Needs review',
    missing: 'Missing',
    current: 'Up to date',
    unknown: 'Not tracked',
    draft: 'Draft',
    published: 'Published',
    back: 'All records',
    loading: 'Loading translations…',
    empty: 'No records on this page.',
    failed: 'Could not load translations.',
    retry: 'Retry',
    previous: 'Previous page',
    next: 'Next page',
    editEn: 'Open EN in editor',
    editRu: 'Open RU in editor',
    glossary: 'Glossary',
    index: 'Browse translations',
    record: 'Record',
    publication: 'Publication',
    reviewHelp:
      'Save a Russian draft. An editor compares it with EN, checks the review box in RU, saves and publishes separately.',
    help: 'The comparison uses the latest saved version. Check the publication status before sharing a link.',
    asSaved:
      'The list shows the saved translation status. Open a record to check its text and source revision.',
    centers: 'Check the localized text. Keep the name, address, phone numbers and URLs unchanged.',
  },
  ru: {
    title: 'Переводы',
    content: 'Статьи, новости и мемы',
    species: 'Виды',
    quizzes: 'Квизы',
    games: 'Игры',
    'rescue-centers': 'Центры помощи',
    state: 'Статус перевода',
    all: 'Все',
    stale: 'Устарел',
    review: 'Нужна проверка',
    missing: 'Нет перевода',
    current: 'Актуален',
    unknown: 'Нет данных',
    draft: 'Черновик',
    published: 'Опубликовано',
    back: 'Все записи',
    loading: 'Загружаем переводы…',
    empty: 'На этой странице нет записей.',
    failed: 'Не удалось загрузить переводы.',
    retry: 'Повторить',
    previous: 'Предыдущая страница',
    next: 'Следующая страница',
    editEn: 'Открыть EN в редакторе',
    editRu: 'Открыть RU в редакторе',
    glossary: 'Глоссарий',
    index: 'Выбор материала',
    record: 'Запись',
    publication: 'Публикация',
    reviewHelp:
      'Сохраните черновик RU. Редактор сверяет текст с EN, отмечает проверку в RU, сохраняет и отдельно публикует.',
    help: 'Для сравнения взята последняя сохранённая версия. Перед отправкой ссылки проверьте статус публикации.',
    asSaved:
      'В списке указан сохранённый статус. Откройте запись для проверки текста и версии исходника.',
    centers:
      'Проверьте перевод текста. Оставляйте название, адрес, телефоны и ссылки без изменений.',
  },
}
const positive = z
  .string()
  .regex(/^[1-9]\d{0,9}$/)
  .transform(Number)
  .pipe(z.int32().positive())
const filter = z.object({
  collection: z.enum(translationCollections).default('content'),
  id: positive.optional(),
  page: positive.optional(),
  state: z.enum(translationStates).optional(),
})
const root = '/admin/translations'
const collectionUrl = (collection: TranslationCollection) => root + '?collection=' + collection
const links = { display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center' } as const
const linkStyle = { paddingBlock: '0.4rem' }
async function Results({
  req,
  language,
  params,
}: {
  req: PayloadRequest
  language: Locale
  params: z.infer<typeof filter>
}) {
  const { collection, id, page = 1, state } = params
  const t = labels[language],
    url = collectionUrl(collection) + (state ? '&state=' + state : '')
  const error = (
    <p role="alert">
      {t.failed}{' '}
      <Link prefetch={false} href={url}>
        {t.retry}
      </Link>
    </p>
  )
  if (id) {
    const data = await readTranslation(req, collection, id, language).catch(() => undefined)
    if (data === undefined) return error
    if (!data) notFound()
    const editor = '/admin/collections/' + collection + '/' + id + '?locale='
    return (
      <>
        <h2>
          {data.slug} · {data.published ? t.published : t.draft}
        </h2>
        <p>{t.help}</p>
        {collection !== 'content' && <p>{t.reviewHelp}</p>}
        {collection === 'rescue-centers' && <p>{t.centers}</p>}
        <nav aria-label={t.record} style={links}>
          <Link prefetch={false} href={url + '&page=' + page} style={linkStyle}>
            {t.back}
          </Link>
          {(collection !== 'rescue-centers' || req.user?.role !== 'translator') && (
            <>
              <Link prefetch={false} href={editor + 'en'} style={linkStyle}>
                {t.editEn}
              </Link>
              <Link prefetch={false} href={editor + 'ru'} style={linkStyle}>
                {t.editRu}
              </Link>
            </>
          )}
        </nav>
        <TranslationComparison
          language={language}
          comparison={data.comparison}
          enMarks={data.enMarks}
          ruMarks={data.ruMarks}
        />
      </>
    )
  }
  const list = await listTranslations(req, collection, page, state).catch(() => null)
  if (!list) return error
  return (
    <>
      <h2>{t[collection]}</h2>
      <p>{t.asSaved}</p>
      <nav aria-label={t.state} style={links}>
        <Link
          href={collectionUrl(collection)}
          prefetch={false}
          aria-current={!state ? 'page' : undefined}
          style={linkStyle}
        >
          {t.all}
        </Link>
        {translationStates.map((value) => (
          <Link
            key={value}
            href={collectionUrl(collection) + '&state=' + value}
            prefetch={false}
            style={linkStyle}
            aria-current={value === state ? 'page' : undefined}
          >
            {value === state ? <strong>{t[value]}</strong> : t[value]}
          </Link>
        ))}
      </nav>
      {!list.docs.length ? (
        <p role="status">{t.empty}</p>
      ) : (
        <div className="table" style={{ overflowX: 'auto' }}>
          <table aria-label={t.index}>
            <thead>
              <tr>
                <th scope="col">{t.record}</th>
                <th scope="col">{t.publication}</th>
                <th scope="col">{t.state}</th>
              </tr>
            </thead>
            <tbody>
              {list.docs.map((doc) => (
                <tr key={doc.id}>
                  <th scope="row">
                    <Link
                      style={{ overflowWrap: 'anywhere' }}
                      href={url + '&page=' + page + '&id=' + doc.id}
                      prefetch={false}
                    >
                      {doc.slug || '#' + doc.id}
                    </Link>
                  </th>
                  <td>{doc.published ? t.published : t.draft}</td>
                  <td>{t[doc.status ?? 'unknown']}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div style={links}>
        {page > 1 && (
          <Link
            href={url + '&page=' + Math.max(1, Math.min(page - 1, list.totalPages))}
            prefetch={false}
            style={linkStyle}
          >
            {t.previous}
          </Link>
        )}
        {page < list.totalPages && (
          <Link href={url + '&page=' + (page + 1)} prefetch={false} style={linkStyle}>
            {t.next}
          </Link>
        )}
      </div>
    </>
  )
}

export async function TranslationsView(props: AdminViewServerProps) {
  const { req, visibleEntities } = props.initPageResult
  if (!req.user || !['admin', 'editor', 'translator'].includes(req.user.role)) notFound()
  const parsed = filter.safeParse(props.searchParams ?? {})
  if (!parsed.success) notFound()
  const language = req.i18n.language === 'ru' ? 'ru' : 'en'
  const t = labels[language]
  return (
    <DefaultTemplate {...props} req={req} visibleEntities={visibleEntities}>
      <Gutter>
        <h1>{t.title}</h1>
        <nav aria-label={t.title} style={links}>
          {translationCollections.map((key) => (
            <Link
              key={key}
              href={collectionUrl(key)}
              prefetch={false}
              style={linkStyle}
              aria-current={key === parsed.data.collection ? 'page' : undefined}
            >
              {key === parsed.data.collection ? <strong>{t[key]}</strong> : t[key]}
            </Link>
          ))}
          <Link href="/admin/collections/glossary" prefetch={false} style={linkStyle}>
            {t.glossary}
          </Link>
        </nav>
        <Suspense fallback={<p role="status">{t.loading}</p>}>
          <Results req={req} language={language} params={parsed.data} />
        </Suspense>
      </Gutter>
    </DefaultTemplate>
  )
}

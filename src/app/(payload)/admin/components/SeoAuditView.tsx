import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { AdminViewServerProps, PayloadRequest } from 'payload'
import { seoReportSchema, seoIssues, seoPageUrl } from '@/agents/seoReport'
import { routeLocales, type Locale } from '@/i18n/config'
import { siteIds, sites } from '@/site/config'

const route = '/admin/seo-audit'
const labels: Record<(typeof seoIssues)[number], Record<Locale, string>> = {
  title: { en: 'Page title', ru: 'Заголовок страницы' },
  description: { en: 'Meta description', ru: 'Метаописание' },
  alt: { en: 'Image alt text', ru: 'Альтернативный текст изображения' },
  canonical: { en: 'Canonical URL', ru: 'Канонический URL' },
  hreflang: { en: 'Language links (hreflang)', ru: 'Языковые ссылки (hreflang)' },
  schema: { en: 'Structured data', ru: 'Структурированные данные' },
  translation: { en: 'Missing translation', ru: 'Нет перевода' },
  duplicate: { en: 'Possible search cannibalization', ru: 'Возможная каннибализация страниц' },
  unreachable: { en: 'Page unreachable', ru: 'Страница недоступна' },
  sitemap: { en: 'Sitemap', ru: 'Карта сайта' },
}

const copy = {
  en: {
    title: 'SEO audit',
    empty: 'No SEO audit has finished yet.',
    error: 'Could not load the latest SEO audit.',
    invalid: 'The latest run has no readable report. Check the audit worker.',
    reload: 'Reload',
    latest: 'Latest run',
    finished: 'Finished',
    success: 'Succeeded',
    failed: 'Failed',
    coverage: 'Pages checked',
    incomplete: 'Coverage is incomplete. Some pages may not have been checked.',
    truncated: 'Only part of the findings list was saved.',
    site: 'Site',
    locale: 'Locale',
    issue: 'Issue',
    all: 'All',
    apply: 'Apply filters',
    reset: 'Clear filters',
    findings: 'Findings shown',
    page: 'Page',
    related: 'Compare with',
    confidence: 'Confidence',
    high: 'High',
    low: 'Low',
    none: 'No findings in the checked pages.',
    noData: 'No findings were saved for this run.',
    noMatch: 'No findings match these filters.',
  },
  ru: {
    title: 'SEO-аудит',
    empty: 'Завершённых SEO-аудитов пока нет.',
    error: 'Не удалось загрузить последний SEO-аудит.',
    invalid: 'Отчёт последнего запуска отсутствует или повреждён. Проверьте работу агента.',
    reload: 'Обновить',
    latest: 'Последний запуск',
    finished: 'Время завершения',
    success: 'Успешно',
    failed: 'Ошибка',
    coverage: 'Проверено страниц',
    incomplete: 'Проверка неполная. Часть страниц могла остаться без проверки.',
    truncated: 'В отчёте сохранена только часть замечаний.',
    site: 'Сайт',
    locale: 'Локаль',
    issue: 'Проблема',
    all: 'Все',
    apply: 'Применить фильтры',
    reset: 'Сбросить фильтры',
    findings: 'Показано замечаний',
    page: 'Страница',
    related: 'Сравнить со страницей',
    confidence: 'Уверенность',
    high: 'Высокая',
    low: 'Низкая',
    none: 'На проверенных страницах проблем не найдено.',
    noData: 'Для этого запуска замечаний не сохранено.',
    noMatch: 'По выбранным фильтрам замечаний нет.',
  },
}

async function latestRun(req: PayloadRequest) {
  const { docs } = await req.payload.find({
    collection: 'agent-runs',
    req,
    user: req.user,
    overrideAccess: false,
    depth: 0,
    where: {
      agentName: { equals: 'seo' },
      status: { in: ['success', 'failed'] },
      finishedAt: { exists: true },
    },
    sort: ['-finishedAt', '-id'],
    limit: 1,
    select: { status: true, finishedAt: true, logs: true },
  })
  const run = docs[0]
  if (!run) return null
  // Never send the original log or validation diagnostics to the client.
  const parsed = seoReportSchema.safeParse(run.logs)
  return {
    success: run.status === 'success',
    finishedAt: run.finishedAt,
    report: parsed.success ? parsed.data : null,
  }
}

type Run = NonNullable<Awaited<ReturnType<typeof latestRun>>>
type Finding = NonNullable<Run['report']>['findings'][number]

function PageLink({ site, locale, path }: Pick<Finding, 'site' | 'locale' | 'path'>) {
  const url = seoPageUrl({ site, locale, path })
  return (
    <a href={url} rel="noreferrer" style={{ overflowWrap: 'anywhere' }}>
      {url}
    </a>
  )
}

const selectStyle = {
  padding: '0.5rem',
  color: 'var(--theme-text)',
  background: 'var(--theme-input-bg)',
  border: '1px solid var(--theme-border-color)',
  borderRadius: 'var(--style-radius-s)',
  maxWidth: '100%',
}

async function Report({
  req,
  language,
  query,
}: {
  req: PayloadRequest
  language: Locale
  query: AdminViewServerProps['searchParams']
}) {
  const t = copy[language]
  const run = await latestRun(req).catch(() => undefined)
  if (!run)
    return (
      <p role={run === null ? 'status' : 'alert'}>
        {run === null ? t.empty : t.error}{' '}
        <Link href={route} prefetch={false}>
          {t.reload}
        </Link>
      </p>
    )
  const time = run.finishedAt && new Date(run.finishedAt)
  const report = run.report
  const summary = (
    <dl style={{ display: 'flex', flexWrap: 'wrap', gap: '1.5rem' }}>
      <div>
        <dt>{t.latest}</dt>
        <dd style={{ margin: 0 }}>
          <strong>{run.success ? t.success : t.failed}</strong>
        </dd>
      </div>
      {time && Number.isFinite(time.getTime()) && (
        <div>
          <dt>{t.finished}</dt>
          <dd style={{ margin: 0 }}>
            <time dateTime={time.toISOString()}>
              {time.toLocaleString(language, { timeZone: 'UTC' })} UTC
            </time>
          </dd>
        </div>
      )}
      {report && (
        <div>
          <dt>{t.coverage}</dt>
          <dd style={{ margin: 0 }}>
            {report.checked} / {report.total}
          </dd>
        </div>
      )}
    </dl>
  )
  if (!report)
    return (
      <>
        {summary}
        <p role="alert">
          {t.invalid}{' '}
          <Link href={route} prefetch={false}>
            {t.reload}
          </Link>
        </p>
      </>
    )

  // Payload uses the locale parameter for its own content language.
  const site = siteIds.find((value) => value === query?.site)
  const locale = routeLocales.find((value) => value === query?.auditLocale)
  const issue = seoIssues.find((value) => value === query?.issue)
  const findings = report.findings.filter(
    (row) =>
      (!site || row.site === site) &&
      (!locale || row.locale === locale) &&
      (!issue || row.issue === issue),
  )
  const incomplete = !run.success || !report.complete || report.checked < report.total
  const noFindings = report.findings.length
    ? t.noMatch
    : incomplete || report.truncated || !report.checked
      ? t.noData
      : t.none

  return (
    <>
      {summary}
      {incomplete && <p role="alert">{t.incomplete}</p>}
      {report.truncated && <p role="status">{t.truncated}</p>}
      <form
        method="get"
        action={route}
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'end',
          gap: '1rem',
          marginBlock: '1.5rem',
        }}
      >
        <label>
          {t.site}
          <br />
          <select name="site" defaultValue={site ?? ''} style={selectStyle}>
            <option value="">{t.all}</option>
            {siteIds.map((id) => (
              <option key={id} value={id}>
                {sites[id].domain}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t.locale}
          <br />
          <select name="auditLocale" defaultValue={locale ?? ''} style={selectStyle}>
            <option value="">{t.all}</option>
            {routeLocales.map((code) => (
              <option key={code} value={code}>
                {code.toUpperCase()}
              </option>
            ))}
          </select>
        </label>
        <label style={{ maxWidth: '100%' }}>
          {t.issue}
          <br />
          <select name="issue" defaultValue={issue ?? ''} style={selectStyle}>
            <option value="">{t.all}</option>
            {seoIssues.map((code) => (
              <option key={code} value={code}>
                {labels[code][language]}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="btn btn--style-secondary btn--size-small"
          style={{ margin: 0 }}
        >
          {t.apply}
        </button>
        <Link href={route} style={{ paddingBlock: '0.5rem' }}>
          {t.reset}
        </Link>
      </form>
      <p role="status">
        {t.findings} · {findings.length} / {report.findings.length}
      </p>
      {findings.length === 0 ? (
        <p role="status">{noFindings}</p>
      ) : (
        <div className="table" style={{ overflowX: 'auto' }}>
          <table aria-label={t.title}>
            <thead>
              <tr>
                <th scope="col">{t.issue}</th>
                <th scope="col">{t.locale}</th>
                <th scope="col">{t.page}</th>
                <th scope="col">{t.related}</th>
                <th scope="col">{t.confidence}</th>
              </tr>
            </thead>
            <tbody>
              {findings.map(({ site, locale, issue, confidence, path, relatedPath }, i) => (
                <tr key={i}>
                  <th scope="row">{labels[issue][language]}</th>
                  <td>{locale.toUpperCase()}</td>
                  <td>
                    {issue === 'translation' ? (
                      <span style={{ overflowWrap: 'anywhere' }}>
                        {seoPageUrl({ site, locale, path })}
                      </span>
                    ) : issue === 'sitemap' && confidence === 'low' ? (
                      <a href={'https://' + sites[site].domain + '/sitemap.xml'} rel="noreferrer">
                        {sites[site].domain}/sitemap.xml
                      </a>
                    ) : (
                      <PageLink site={site} locale={locale} path={path} />
                    )}
                  </td>
                  <td>
                    {issue === 'translation' ? (
                      <PageLink site={site} locale={locale === 'en' ? 'ru' : 'en'} path={path} />
                    ) : relatedPath !== undefined ? (
                      <PageLink site={site} locale={locale} path={relatedPath} />
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>{t[confidence]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

export async function SeoAuditView(props: AdminViewServerProps) {
  const { req, visibleEntities } = props.initPageResult
  if (!req.user || !['admin', 'editor'].includes(req.user.role)) notFound()
  const language = req.i18n.language === 'ru' ? 'ru' : 'en'
  return (
    <DefaultTemplate {...props} req={req} visibleEntities={visibleEntities}>
      <Gutter>
        <h1>{copy[language].title}</h1>
        <Report req={req} language={language} query={props.searchParams} />
      </Gutter>
    </DefaultTemplate>
  )
}

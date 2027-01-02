import { z } from 'zod'
import { locales, routeLocales, type RouteLocale } from '../i18n/config'
import { siteBaseUrl, siteIds, sites, type SiteId } from '../site/config'
import { legalSlugs, type LegalSlug } from '../site/legalRoutes'

// Keep input fixed. The worker never consumes operators' URL lists or report bodies.
// Preserve the exact v1 inventory for read-only access to historical rows.
const previousAuthorities = [
  {
    label: 'GDPR',
    url: 'https://publications.europa.eu/resource/cellar/3e485e15-11bd-11e6-ba9a-01aa75ed71a1.0006.03/DOC_1',
    anchor: 'art_13',
    markers: [
      'data protection regulation',
      'data minimisation',
      'information to be provided where personal data',
    ],
    kind: 'law',
  },
  {
    label: 'DSA',
    url: 'https://publications.europa.eu/resource/cellar/3ff67256-55c4-11ed-92ed-01aa75ed71a1.0006.03/DOC_1',
    anchor: 'art_16',
    markers: ['digital services act', 'notice and action mechanisms', 'hosting services'],
    kind: 'law',
  },
  {
    label: 'AI Act',
    url: 'https://publications.europa.eu/resource/cellar/dc8116a1-3fe6-11ef-865a-01aa75ed71a1.0006.03/DOC_1',
    anchor: 'art_50',
    markers: [
      'artificial intelligence act',
      'transparency obligations for providers',
      'editorial responsibility',
    ],
    kind: 'law',
  },
  {
    label: 'DDG',
    url: 'https://www.gesetze-im-internet.de/ddg/__5.html',
    anchor: '',
    markers: ['ddg', 'allgemeine informationspflichten', 'diensteanbieter'],
    kind: 'law',
  },
  {
    label: 'MStV',
    url: 'https://www.gesetze-bayern.de/Content/Document/MStV-18',
    anchor: '',
    markers: ['mstv', 'informationspflichten und auskunftsrechte', 'verantwortlichen'],
    kind: 'law',
  },
  {
    label: 'TDDDG',
    url: 'https://www.gesetze-im-internet.de/ttdsg/__25.html',
    anchor: '',
    markers: ['tdddg', 'endeinrichtungen', 'unbedingt erforderlich'],
    kind: 'law',
  },
  {
    label: 'Next.js',
    url: 'https://github.com/vercel/next.js/security/advisories',
    anchor: '',
    markers: ['security advisories', 'ghsa-', 'vercel/next.js'],
    kind: 'github',
  },
  {
    label: 'Payload',
    url: 'https://github.com/payloadcms/payload/security/advisories',
    anchor: '',
    markers: ['security advisories', 'ghsa-', 'payloadcms/payload'],
    kind: 'github',
  },
  {
    label: 'Node.js',
    url: 'https://nodejs.org/en/blog/vulnerability',
    anchor: '',
    markers: ['vulnerabilities', 'security releases'],
    kind: 'node',
  },
] as const

export const authorities = [
  ...previousAuthorities,
  {
    label: 'European Commission · AI Act transparency',
    url: 'https://digital-strategy.ec.europa.eu/en/faqs/transparency-obligations-under-article-50-ai-act',
    anchor: '',
    markers: ['article 50', 'transparency obligations', 'editorial responsibility'],
    kind: 'law',
  },
  {
    label: 'BFSG',
    url: 'https://www.gesetze-im-internet.de/bfsg/__3.html',
    anchor: '',
    markers: ['bfsg', 'kleinstunternehmen', 'dienstleistungen'],
    kind: 'law',
  },
] as const
export type Authority = (typeof authorities)[number]

export type PageTarget = {
  site: SiteId
  locale: RouteLocale
  slug: LegalSlug | 'report' | 'feedback' | ''
  review: boolean
  url: string
}
function page(
  site: SiteId,
  locale: RouteLocale,
  slug: PageTarget['slug'],
  review = false,
): PageTarget {
  return {
    site,
    locale,
    slug,
    review,
    url:
      siteBaseUrl(sites[site]) +
      '/' +
      locale +
      (slug ? '/' + slug : '') +
      (review && slug === 'report' ? '?review=1' : ''),
  }
}

const previousPages = siteIds.flatMap((site) => [
  ...locales.map((lang) => page(site, lang, '')),
  ...routeLocales.flatMap((lang) => legalSlugs.map((slug) => page(site, lang, slug))),
  ...(site === 'sealrescue' ? locales.map((lang) => page(site, lang, 'report')) : []),
])

export const auditPages = [
  ...previousPages,
  ...locales.map((locale) => page('sealife', locale, 'feedback', true)),
  ...locales.map((locale) => page('sealrescue', locale, 'report', true)),
]

export const pageAdvice = {
  unavailable: 'Страница недоступна для проверки. Уточнить статус запуска и повторить запрос.',
  identity: 'Проверить домен, язык и заголовок страницы.',
  footer: 'Восстановить четыре ссылки на правовые страницы нужной локали.',
  draft: 'Заполнить реквизиты и согласовать документ с юристом до снятия отметки черновика.',
  contact:
    'Проверить контакт оператора и сведения об ответственном за редакционные материалы (DDG, MStV).',
  controls: 'Проверить включение и отзыв аналитики в настройках cookie (TDDDG).',
  tracker: 'Проверить загрузку скрипта в HTML до согласия. Убрать преждевременное подключение.',
  email: 'Убрать поле для сбора электронной почты посетителя.',
  reporting: 'Проверить доступность приёма жалоб и переход к контакту оператора (DSA).',
  nosniff: 'Восстановить запрет определения типа по содержимому.',
  framing: 'Проверить защиту встраивания и разрешённые источники фреймов.',
  referrer: 'Ограничить передачу полного адреса страницы на сторонние сайты.',
} as const
export type PageIssue = keyof typeof pageAdvice
const issueSchema = z.enum(Object.keys(pageAdvice) as [PageIssue, ...PageIssue[]])
const count = z.number().int().min(0).max(1_000_000)
export const dependencySchema = z.strictObject({
  info: count,
  low: count,
  moderate: count,
  high: count,
  critical: count,
})
export type DependencyCounts = z.infer<typeof dependencySchema>

const sourceSchema = z.strictObject({
  url: z.string().max(2048),
  digest: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .nullable(),
})
const pageSchema = z.strictObject({
  url: z.string().max(512),
  issues: z
    .array(issueSchema)
    .max(Object.keys(pageAdvice).length)
    .refine(
      (rows) =>
        new Set(rows).size === rows.length && (!rows.includes('unavailable') || rows.length === 1),
    ),
})
type Observations = {
  sources: z.infer<typeof sourceSchema>[]
  pages: z.infer<typeof pageSchema>[]
  dependencies: DependencyCounts | null
}
export function coverage(rows: Observations) {
  return (
    rows.dependencies !== null &&
    rows.sources.every((s) => s.digest !== null) &&
    rows.pages.every((p) => !p.issues.includes('unavailable'))
  )
}

function schemaFor<V extends 1 | 2>(
  version: V,
  sources: readonly Authority[],
  pages: readonly PageTarget[],
) {
  return z
    .strictObject({
      version: z.literal(version),
      startedAt: z.iso.datetime({ precision: 3 }),
      checkedAt: z.iso.datetime({ precision: 3 }),
      sources: z
        .array(sourceSchema)
        .length(sources.length)
        .refine((rows) => rows.every((r, i) => r.url === sources[i]?.url)),
      pages: z
        .array(pageSchema)
        .length(pages.length)
        .refine((rows) => rows.every((r, i) => r.url === pages[i]?.url)),
      dependencies: dependencySchema.nullable(),
      complete: z.boolean(),
    })
    .refine(
      (row) =>
        row.complete === coverage(row) &&
        Date.parse(row.startedAt) <= Date.parse(row.checkedAt) &&
        Date.parse(row.checkedAt) - Date.parse(row.startedAt) <= 30 * 60_000 &&
        halfMonth(row.startedAt) === halfMonth(row.checkedAt),
    )
}

// Only v2 may be created. A past v1 must still validate before it can be reused or compared.
export const complianceReport = schemaFor(2, authorities, auditPages)
export const complianceHistory = z.union([
  complianceReport,
  schemaFor(1, previousAuthorities, previousPages),
])
export type ComplianceReport = z.infer<typeof complianceReport>
export type ComplianceHistory = z.infer<typeof complianceHistory>

export function halfMonth(iso: string) {
  const date = new Date(iso)
  return date.toISOString().slice(0, 8) + (date.getUTCDate() < 15 ? '01' : '15')
}

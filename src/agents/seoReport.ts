import { z } from 'zod'
import { routeLocales, type RouteLocale } from '../i18n/config'
import { siteIds, siteBaseUrl, sites, type SiteId } from '../site/config'
import { legalSlugs } from '../site/legalRoutes'

export const seoIssues = [
  'title',
  'description',
  'alt',
  'canonical',
  'hreflang',
  'schema',
  'translation',
  'duplicate',
  'unreachable',
  'sitemap',
] as const
export const maxFindings = 500
// A site-relative, unlocalized route. Never accept a host, query, encoded delimiter or dot segment.
export const seoPath = z
  .string()
  .max(430)
  .regex(/^(?:\/[a-zA-Z0-9_-]+){0,2}$/)
const validLocale = (locale: RouteLocale, path: string) =>
  locale !== 'de' || legalSlugs.some((slug) => path === '/' + slug)
const finding = z
  .strictObject({
    site: z.enum(siteIds),
    locale: z.enum(routeLocales),
    path: seoPath,
    issue: z.enum(seoIssues),
    relatedPath: seoPath.optional(),
    confidence: z.enum(['low', 'high']),
  })
  .refine(
    (row) =>
      validLocale(row.locale, row.path) &&
      (row.issue === 'duplicate'
        ? row.confidence === 'low' &&
          row.relatedPath !== undefined &&
          row.path !== row.relatedPath &&
          validLocale(row.locale, row.relatedPath)
        : row.relatedPath === undefined),
  )
export type SeoFinding = z.infer<typeof finding>

export const seoReportSchema = z
  .strictObject({
    version: z.literal(1),
    checkedAt: z.iso.datetime(),
    complete: z.boolean(),
    total: z.int().nonnegative(),
    checked: z.int().nonnegative(),
    truncated: z.boolean(),
    findings: z.array(finding).max(maxFindings),
  })
  .refine(
    (report) =>
      report.checked <= report.total &&
      (!report.complete ||
        (report.total > 0 &&
          report.total === report.checked &&
          !report.findings.some((row) => row.issue === 'unreachable'))),
  )
export type SeoReport = z.infer<typeof seoReportSchema>

export function seoPageUrl({
  site,
  locale,
  path,
}: {
  site: SiteId
  locale: RouteLocale
  path: string
}) {
  if (!validLocale(locale, path)) throw new Error('invalid_route_locale')
  return siteBaseUrl(sites[site]) + '/' + locale + seoPath.parse(path)
}

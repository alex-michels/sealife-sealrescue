import type { Page } from 'playwright'
import { fallbackLocale, locales } from '../i18n/config'
import { siteBaseUrl, siteIds, sites } from '../site/config'
import { staticPages } from '../site/staticPages'
import { AgentError, type AgentCMSClient } from './cmsClient'
import { inspectPage } from './seoInspect'
import { publishedPages, type SeoGroup } from './seoInventory'
import {
  maxFindings,
  seoPageUrl,
  seoReportSchema,
  type SeoFinding,
  type SeoReport,
} from './seoReport'
import { downloadSource, launchSourceBrowser } from './sourceFetcher'

type Download = (url: URL, kind: 'page' | 'sitemap') => Promise<string>
type Target = Pick<SeoFinding, 'site' | 'path' | 'locale'>
type Check = Target & { alternates: Record<string, string>; schema?: SeoGroup['schema'] }

function plan(groups: SeoGroup[], report: (row: SeoFinding) => void) {
  const pages = new Map<string, Check>()
  for (const { site, path, locales: available, schema } of groups) {
    for (const locale of locales) {
      if (!available.includes(locale))
        report({ site, path, locale, issue: 'translation', confidence: 'high' })
    }
    const alternates: Record<string, string> = {}
    for (const locale of available) alternates[locale] = seoPageUrl({ site, path, locale })
    const primary = available.includes(fallbackLocale) ? fallbackLocale : available[0]
    if (!primary) continue
    alternates['x-default'] = alternates[primary]
    for (const locale of available) {
      if (pages.has(alternates[locale])) throw new AgentError('ambiguous_seo_route')
      pages.set(alternates[locale], { site, path, locale, schema, alternates })
    }
  }
  return pages
}

// XML can only inform coverage. An unexpected URL in it must never become a request target.
export async function sitemapLocations(page: Page, xml: string) {
  if (/<!DOCTYPE/i.test(xml)) throw new AgentError('invalid_sitemap')
  return page.evaluate((source) => {
    const doc = new DOMParser().parseFromString(source, 'application/xml')
    if (doc.querySelector('parsererror') || doc.documentElement.localName !== 'urlset') return []
    return Array.from(doc.documentElement.children, (entry) => {
      const loc = entry.querySelectorAll(':scope > loc')
      return entry.localName === 'url' && loc.length === 1 ? (loc[0].textContent?.trim() ?? '') : ''
    })
  }, xml)
}

export async function scanPages(
  page: Page,
  groups: SeoGroup[],
  download: Download = downloadSource,
): Promise<SeoReport> {
  const checkedAt = new Date().toISOString()
  const findings: SeoFinding[] = []
  let truncated = false
  let checked = 0
  let complete = true
  const report = (row: SeoFinding) => {
    if (findings.length < maxFindings) findings.push(row)
    else truncated = true
  }
  const pages = plan(groups, report)
  const titles = new Map<string, string>()
  const deadline = Date.now() + 15 * 60 * 1000
  for (const site of siteIds) {
    const expected = [...pages].filter(([, target]) => target.site === site)
    if (!expected.length) continue
    const base = siteBaseUrl(sites[site])
    try {
      const xml = await download(new URL(base + '/sitemap.xml'), 'sitemap')
      const entries = await sitemapLocations(page, xml)
      const listed = new Set(entries)
      if (
        !entries.length ||
        entries.length !== listed.size ||
        entries.some((url) => pages.get(url)?.site !== site)
      ) {
        throw new AgentError('invalid_sitemap')
      }
      for (const [url, { locale, path }] of expected) {
        if (listed.has(url)) continue
        complete = false
        report({ site, path, locale, issue: 'sitemap', confidence: 'high' })
      }
    } catch {
      complete = false
      report({ site, path: '', locale: fallbackLocale, issue: 'sitemap', confidence: 'low' })
    }
  }

  for (const [url, { site, path, locale, alternates, schema }] of pages) {
    if (Date.now() >= deadline) {
      complete = false
      break
    }
    const target = { site, path, locale }
    try {
      const html = await download(new URL(url), 'page')
      const result = await inspectPage(page, html, { url, alternates, schema })
      checked++
      for (const issue of result.problems) report({ ...target, issue, confidence: 'high' })
      // An identical title is a review candidate, not evidence about real search rankings.
      const normalized = result.title.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim()
      if (!normalized) continue
      const key = site + '/' + locale + '/' + normalized
      const prior = titles.get(key)
      if (prior !== undefined)
        report({ ...target, issue: 'duplicate', relatedPath: prior, confidence: 'low' })
      else titles.set(key, path)
    } catch {
      complete = false
      report({ ...target, issue: 'unreachable', confidence: 'low' })
    }
  }
  return seoReportSchema.parse({
    version: 1,
    checkedAt,
    complete,
    total: pages.size,
    checked,
    truncated,
    findings,
  })
}

async function audit(client: AgentCMSClient, download: Download) {
  const groups: SeoGroup[] = siteIds.flatMap((site) =>
    staticPages(site).map((group) => ({
      site,
      ...group,
      ...(group.path === '' && { schema: 'WebSite' as const }),
    })),
  )
  groups.push(...(await publishedPages(client)))
  const browser = await launchSourceBrowser()
  try {
    const context = await browser.newContext({
      javaScriptEnabled: false,
      serviceWorkers: 'block',
      acceptDownloads: false,
    })
    await context.route('**/*', (route) => route.abort())
    return await scanPages(await context.newPage(), groups, download)
  } finally {
    await browser.close()
  }
}

export class UnconfirmedSeoRun extends AgentError {
  constructor(readonly runId: number) {
    super('finalization_unconfirmed')
  }
}

export async function runSeoAudit(client: AgentCMSClient, download: Download = downloadSource) {
  await client.authenticate()
  const runId = await client.create('agent-runs', {
    agentName: 'seo',
    status: 'running',
    startedAt: new Date().toISOString(),
    cost: 0,
    proposalsCreated: 0,
  })
  // Avoid automatic retries. If the CMS response is lost, the write may have succeeded.
  const logs = await audit(client, download).catch(() => undefined)
  try {
    await client.finishRun(runId, {
      status: logs?.complete ? 'success' : 'failed',
      finishedAt: new Date().toISOString(),
      logs: logs ?? null,
    })
  } catch {
    throw new UnconfirmedSeoRun(runId)
  }
  if (!logs) throw new AgentError('seo_audit_failed')
  return {
    runId,
    complete: logs.complete,
    checked: logs.checked,
    total: logs.total,
    findings: logs.findings.length,
    truncated: logs.truncated,
  }
}

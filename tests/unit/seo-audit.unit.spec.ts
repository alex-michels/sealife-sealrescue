// @vitest-environment jsdom
import type { Page } from 'playwright'
import { describe, expect, it, vi } from 'vitest'
import { scanPages, runSeoAudit } from '@/agents/seoAudit'
import { AgentCMSClient } from '@/agents/cmsClient'
import { maxFindings, seoReportSchema } from '@/agents/seoReport'
import type { SeoGroup } from '@/agents/seoInventory'

vi.mock('@/agents/sourceFetcher', () => ({ downloadSource: vi.fn(), launchSourceBrowser: vi.fn() }))
const page = {
  evaluate: async (fn: (source: string) => unknown, source: string) => fn(source),
} as unknown as Page
const root = 'https://sealife.info'
function group(path: string): SeoGroup {
  return { site: 'sealife', path, locales: ['en'] }
}
function map(urls: string[]) {
  return (
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    urls.map((url) => '<url><loc>' + url + '</loc></url>').join('') +
    '</urlset>'
  )
}
const groups: SeoGroup[] = [
  group('/a'),
  group('/b'),
  { ...group('/c'), site: 'sealrescue' },
  { ...group('/d'), locales: ['ru'] },
]
function html(url: URL) {
  const locale = url.pathname.slice(1, 3)
  return `<title>${url.pathname.endsWith('/b') ? 'ONE   title' : 'One title'}</title>
  <link rel="canonical" href="${url}"><link rel="alternate" hreflang="${locale}" href="${url}">
  <link rel="alternate" hreflang="x-default" href="${url}"><meta name="description" content="review">`
}

describe('SEO report', () => {
  it('scopes duplicate candidates to host and locale and checks only published translations', async () => {
    const requested: string[] = []
    const report = await scanPages(page, groups, async (url, kind) => {
      if (kind === 'sitemap')
        return map(
          (url.origin === root ? ['/en/a', '/en/b', '/ru/d'] : ['/en/c']).map(
            (path) => url.origin + path,
          ),
        )
      requested.push(url.href)
      return html(url)
    })
    expect(requested).toEqual([
      root + '/en/a',
      root + '/en/b',
      'https://sealrescue.info/en/c',
      root + '/ru/d',
    ])
    expect(report).toMatchObject({ total: 4, checked: 4, complete: true, truncated: false })
    expect(report.findings.filter((row) => row.issue === 'duplicate')).toEqual([
      {
        site: 'sealife',
        locale: 'en',
        path: '/b',
        relatedPath: '/a',
        issue: 'duplicate',
        confidence: 'low',
      },
    ])
    expect(report.findings.filter((row) => row.issue === 'translation')).toHaveLength(4)
    expect(report.findings).toHaveLength(5)
    expect(JSON.stringify(report)).not.toContain('One title')
  })
  it('marks a partial sitemap and an unavailable page without leaking the failure body', async () => {
    const report = await scanPages(page, groups.slice(0, 2), async (url, kind) => {
      if (kind === 'sitemap') return map([root + '/en/b'])
      if (url.pathname === '/en/a') throw new Error('private:token')
      return '<img>'
    })
    expect(report).toMatchObject({ checked: 1, total: 2, complete: false })
    expect(report.findings.map((row) => row.issue)).toEqual([
      'translation',
      'translation',
      'sitemap',
      'unreachable',
      'title',
      'description',
      'alt',
      'canonical',
      'hreflang',
    ])
    expect(JSON.stringify(report)).not.toContain('private')
  })
  it.each([
    map(['https://outside.test/']),
    '<urlset>',
    '<!DOCTYPE x><urlset/>',
    map([root + '/en/a', root + '/en/a']),
  ])('never follows sitemap URLs', async (xml) => {
    const fetcher = vi.fn(async (url: URL, kind: string) => (kind === 'sitemap' ? xml : html(url)))
    const result = await scanPages(page, [group('/a')], fetcher)
    expect(result.complete).toBe(false)
    expect(result.findings).toContainEqual(expect.objectContaining({ issue: 'sitemap' }))
    expect(fetcher.mock.calls.map(([url]) => url.href)).toEqual([
      root + '/sitemap.xml',
      root + '/en/a',
    ])
  })
  it('bounds reports independently of coverage', async () => {
    const pages = Array.from({ length: maxFindings + 1 }, (_, i) => group('/s' + i))
    const result = await scanPages(page, pages, async () => {
      throw new Error()
    })
    expect(result.truncated).toBe(true)
    expect(result.findings).toHaveLength(maxFindings)
    expect(result.complete).toBe(false)
  })
  it('rejects duplicate routes, hidden data and unsafe report links', async () => {
    await expect(scanPages(page, [group('/a'), group('/a')])).rejects.toThrow('ambiguous_seo_route')
    const report = await scanPages(page, [group('/a')], async () => {
      throw new Error()
    })
    const findings = report.findings
    for (const override of [
      { locale: 'de' },
      { path: '//evil.test' },
      { path: '/a?answer=2' },
      { path: '/../admin' },
      { path: '/%2e' },
      { relatedPath: '/another' },
      { html: 'body' },
      { issue: 'duplicate' },
    ])
      expect(
        seoReportSchema.safeParse({ ...report, findings: [{ ...findings[0], ...override }] })
          .success,
      ).toBe(false)
    expect(seoReportSchema.safeParse({ ...report, complete: true }).success).toBe(false)
  })
  it('requires an agent session and logs a closed failure if inventory is invalid', async () => {
    const writes: unknown[] = []
    const client = new AgentCMSClient('https://cms.test', 'mock', async (request, init) => {
      if (String(request).endsWith('/me')) return Response.json({ user: { role: 'agent', id: 1 } })
      if (init?.method !== 'GET') writes.push(JSON.parse(String(init?.body)))
      return Response.json({ doc: { id: 5 }, secret: 'private-value' })
    })
    await expect(runSeoAudit(client)).rejects.toThrow('seo_audit_failed')
    expect(writes).toMatchObject([
      { agentName: 'seo', status: 'running', cost: 0 },
      { status: 'failed' },
    ])
    expect(JSON.stringify(writes)).not.toContain('private-value')
    const finish = vi.spyOn(client, 'finishRun').mockRejectedValueOnce(new Error('private-value'))
    await expect(runSeoAudit(client)).rejects.toMatchObject({
      code: 'finalization_unconfirmed',
      runId: 5,
    })
    expect(finish).toHaveBeenCalledTimes(1)
    const editor = new AgentCMSClient('https://cms.test', 'mock', async () =>
      Response.json({ user: { role: 'editor', id: 1 } }),
    )
    await expect(runSeoAudit(editor)).rejects.toThrow('agent_account_required')
  })
})

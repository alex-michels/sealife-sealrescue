import { randomUUID } from 'node:crypto'
import { test, expect } from '@playwright/test'
import { getPayload } from 'payload'
import config from '../../src/payload.config.js'
import { AgentCMSClient } from '../../src/agents/cmsClient'
import { runSeoAudit } from '../../src/agents/seoAudit'
import { publishedPages } from '../../src/agents/seoInventory'
import { seoReportSchema } from '../../src/agents/seoReport'

// The CMS is real. Only the two public HTTPS origins are mapped to the local test server.
// Public requests use a separate anonymous transport, never an editor or agent cookie.
const base = 'http://localhost:3000'

test('M3-T03 · audit the two rendered sites and persist one bounded report with a service key', async () => {
  test.setTimeout(900_000)
  const payload = await getPayload({ config })
  const slug = 'seo-' + randomUUID()
  const records: {
    collection: 'agent-runs' | 'users' | 'content' | 'rescue-centers' | 'species'
    id: number
  }[] = []
  const account = async () => {
    const apiKey = randomUUID()
    const user = await payload.create({
      collection: 'users',
      data: {
        role: 'agent',
        email: randomUUID() + '@test.local',
        password: randomUUID(),
        enableAPIKey: true,
        apiKey,
      },
    })
    records.push({ collection: 'users', id: user.id })
    return new AgentCMSClient(base, apiKey)
  }
  try {
    const client = await account()
    const other = await account()
    const article = await payload.create({
      collection: 'content',
      locale: 'en',
      data: {
        type: 'news',
        slug,
        title: 'A test newsroom',
        excerpt: 'A public summary',
        _status: 'published',
      },
    })
    records.push({ collection: 'content', id: article.id })
    await payload.update({
      collection: 'content',
      id: article.id,
      locale: 'ru',
      draft: true,
      data: {
        title: 'Черновик',
        _status: 'draft',
      },
    })
    const specimen = await payload.create({
      collection: 'species',
      locale: 'ru',
      data: {
        name: 'Вид для теста',
        latin: 'Test',
        slug,
        _status: 'published',
      },
    })
    records.push({ collection: 'species', id: specimen.id })
    const center = await payload.create({
      collection: 'rescue-centers',
      locale: 'en',
      data: {
        name: 'Test center',
        country: 'Test',
        status: 'needs_check',
        slug,
        _status: 'published',
      },
    })
    records.push({ collection: 'rescue-centers', id: center.id })

    const pages = await publishedPages(client)
    expect(pages).toEqual(
      expect.arrayContaining([
        { site: 'sealife', path: '/' + slug, locales: ['en'], schema: 'NewsArticle' },
        { site: 'sealife', path: '/species/' + slug, locales: ['ru'] },
        { site: 'sealrescue', path: '/rescue-centers/' + slug, locales: ['ru', 'en'] },
      ]),
    )
    const create = client.create.bind(client)
    client.create = async (collection, data) => {
      expect(collection).toBe('agent-runs')
      const id = await create(collection, data)
      records.push({ collection: 'agent-runs', id })
      await expect(other.finishRun(id, { status: 'failed' })).rejects.toThrow('cms_http_403')
      await expect(
        client.finishRun(id, { status: 'success', logs: { html: 'private' } }),
      ).rejects.toThrow('cms_http_400')
      return id
    }
    const seen: string[] = []
    const result = await runSeoAudit(client, async (url) => {
      expect(['https://sealife.info', 'https://sealrescue.info']).toContain(url.origin)
      const local = new URL(url.pathname, base)
      local.searchParams.set('site', url.hostname === 'sealife.info' ? 'sealife' : 'sealrescue')
      seen.push(url.href)
      const response = await fetch(local, { redirect: 'error' })
      if (!response.ok) throw new Error('test page unavailable')
      return response.text()
    })
    const run = await payload.findByID({ collection: 'agent-runs', id: result.runId })
    const report = seoReportSchema.parse(run.logs)
    expect(report.findings.filter((row) => ['unreachable', 'sitemap'].includes(row.issue))).toEqual(
      [],
    )
    expect(report).toMatchObject({ complete: true, truncated: false, checked: seen.length - 2 })
    expect(run).toMatchObject({ agentName: 'seo', status: 'success', cost: 0, proposalsCreated: 0 })
    expect(seen).toContain('https://sealrescue.info/de/privacy')
    expect(seen).toContain('https://sealife.info/en/' + slug)
    expect(seen).not.toContain('https://sealife.info/ru/' + slug)
    expect(seen).toContain('https://sealrescue.info/ru/rescue-centers/' + slug)
    const story = report.findings.filter((row) => row.path === '/' + slug)
    expect(story).toEqual([
      { site: 'sealife', locale: 'ru', path: '/' + slug, issue: 'translation', confidence: 'high' },
    ])
    expect(report.findings.filter((row) => row.issue === 'schema' && !row.path)).toEqual([])
    expect(JSON.stringify(run.logs)).not.toContain('A test newsroom')
    await expect(client.finishRun(run.id, { status: 'failed' })).rejects.toThrow('cms_http_403')
    await expect(client.request('/api/agent-runs/' + run.id)).rejects.toThrow(/cms_http_40[34]/)
  } finally {
    for (const { collection, id } of records.reverse()) await payload.delete({ collection, id })
  }
})

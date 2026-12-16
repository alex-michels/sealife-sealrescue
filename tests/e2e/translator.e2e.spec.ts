import { randomUUID } from 'node:crypto'
import { test, expect } from '@playwright/test'
import { getPayload } from 'payload'
import config from '../../src/payload.config.js'
import { AgentCMSClient } from '../../src/agents/cmsClient'
import { runTranslator } from '../../src/agents/translator'
import { login } from '../helpers/login'

const base = 'http://localhost:3000'

test('M3-T02 · local translator to pending proposal to reviewed RU draft via REST', async ({
  page,
}) => {
  test.setTimeout(300_000)
  const payload = await getPayload({ config })
  const slug = 'translate-' + randomUUID()
  const records: {
    collection: 'users' | 'glossary' | 'sources' | 'content' | 'agent-runs' | 'agent-proposals'
    id: number
  }[] = []
  const account = () => ({ email: randomUUID() + '@test.local', password: randomUUID() })
  try {
    const apiKey = randomUUID()
    const user = await payload.create({
      collection: 'users',
      data: { ...account(), role: 'agent', apiKey, enableAPIKey: true },
    })
    records.push({ collection: 'users', id: user.id })
    const credentials = account()
    const editor = await payload.create({
      collection: 'users',
      data: { ...credentials, role: 'editor' },
    })
    records.push({ collection: 'users', id: editor.id })
    const client = new AgentCMSClient(base, apiKey)
    const source = await payload.create({
      collection: 'sources',
      user: editor,
      data: { url: 'https://example.org/' + slug, type: 'official', trustLevel: 0.9 },
    })
    records.push({ collection: 'sources', id: source.id })
    const glossary = await payload.create({
      collection: 'glossary',
      locale: 'en',
      data: { category: 'term', source: 'Тестовый заголовок', translation: 'Test heading' },
    })
    records.push({ collection: 'glossary', id: glossary.id })
    const content = await payload.create({
      collection: 'content',
      locale: 'en',
      data: {
        type: 'article',
        slug,
        title: 'Test heading',
        sources: [source.id],
        _status: 'published',
      },
    })
    records.push({ collection: 'content', id: content.id })
    const quote = 'Test heading for this fixture.'
    const run = await runTranslator(client, content.id, {
      fetchSource: async (s) => ({
        sourceId: s.id,
        url: s.url,
        checkedAt: new Date().toISOString(),
        text: quote,
      }),
      translate: async (input) => {
        expect(input.segments[0].hints[0].options[0].russian).toBe('Тестовый заголовок')
        return {
          segments: [{ id: 'title', text: 'Тестовый заголовок', sourceId: source.id, quote }],
        }
      },
    })
    records.push({ collection: 'agent-runs', id: run.runId })
    expect(run.event).toBe('queued')
    const pid = run.proposalId!
    records.push({ collection: 'agent-proposals', id: pid })
    const read = () => payload.findByID({ collection: 'agent-proposals', id: pid, depth: 0 })
    const proposal = await read()
    expect(proposal).toMatchObject({
      status: 'pending',
      agentRun: run.runId,
      targetId: String(content.id),
    })
    const audit = await payload.findByID({ collection: 'agent-runs', id: run.runId })
    expect(audit).toMatchObject({
      cost: 0,
      status: 'success',
      proposalsCreated: 1,
      logs: { event: 'queued', proposalId: pid },
    })
    expect(JSON.stringify(audit.logs)).not.toContain('Test heading')
    const path = '/api/agent-proposals/' + pid + '/review'
    await expect(
      client.request(path, 'POST', { action: 'approve', expectedUpdatedAt: proposal.updatedAt }),
    ).rejects.toThrow('cms_http_403')
    await login({ page, user: credentials })
    for (const action of ['approve', 'apply']) {
      const response = await page.request.post(base + path, {
        headers: { Origin: base },
        data: { action, expectedUpdatedAt: (await read()).updatedAt },
      })
      expect(response.status(), await response.text()).toBe(200)
    }
    const ru = await payload.findByID({
      collection: 'content',
      id: content.id,
      locale: 'ru',
      draft: true,
      fallbackLocale: false,
    })
    expect(ru).toMatchObject({
      title: 'Тестовый заголовок',
      _status: 'draft',
      provenance: { aiTranslated: true },
    })
    const publicRu = await payload.findByID({
      collection: 'content',
      id: content.id,
      locale: 'ru',
      draft: false,
      fallbackLocale: false,
      overrideAccess: false,
    })
    expect(publicRu.title).toBeFalsy()
  } finally {
    for (const { collection, id } of records.reverse()) await payload.delete({ collection, id })
  }
})

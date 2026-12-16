import { createHash, randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { createLocalReq, getPayload } from 'payload'
import { z } from 'zod'
import config from '../../src/payload.config'
import { AgentCMSClient } from '../../src/agents/cmsClient'
import { runContentAdmin } from '../../src/agents/contentAdmin'
import { prepareResearcherNews } from '../../src/agents/researcherNews'
import { reviewProposal } from '../../src/agents/reviewService'
import { login } from '../helpers/login'

const base = 'http://localhost:3000'
const title = 'Harbour Rescue Centre releases two seals'
const post = z.object({ to: z.string().min(1) })

type Collection =
  'users' | 'sources' | 'rescue-centers' | 'content' | 'agent-proposals' | 'agent-runs'

test('M3-T01 · Content Admin queues once and the editor enriches the existing EN draft', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000)
  const payload = await getPayload({ config })
  const created: Array<{ collection: Collection; id: number }> = []
  const track = <T extends { id: number }>(collection: Collection, doc: T) => {
    created.push({ collection, id: doc.id })
    return doc
  }
  const user = {
    email: randomUUID() + '@test.local',
    password: randomUUID(),
    role: 'editor' as const,
  }
  const apiKey = randomUUID()
  const website = 'https://' + randomUUID() + '.example/'
  const current = (id: number) => payload.findByID({ collection: 'agent-proposals', id, depth: 0 })
  try {
    const editor = track('users', await payload.create({ collection: 'users', data: user }))
    const agent = track(
      'users',
      await payload.create({
        collection: 'users',
        data: {
          role: 'agent',
          email: randomUUID() + '@test.local',
          password: randomUUID(),
          enableAPIKey: true,
          apiKey,
        },
      }),
    )
    const centre = track(
      'rescue-centers',
      await payload.create({
        collection: 'rescue-centers',
        draft: true,
        data: {
          name: 'Harbour Rescue Centre',
          country: 'Test',
          website,
          slug: 'news-' + randomUUID(),
          _status: 'draft',
        },
      }),
    )
    const source = track(
      'sources',
      await payload.create({
        collection: 'sources',
        data: { url: website + 'updates', type: 'official', trustLevel: 0.99 },
      }),
    )

    // Start from a real applied Researcher signal. Only the external page is a fixture.
    const checkedAt = new Date().toISOString()
    const eventDate = checkedAt.slice(0, 10)
    const quote = 'On ' + eventDate + ', Harbour Rescue Centre released two seals.'
    const text = quote + ' More updates.'
    const signal = prepareResearcherNews(
      {
        schemaVersion: 1,
        proposalType: 'news_draft',
        locale: 'en',
        targetId: String(centre.id),
        sourceId: source.id,
        quote,
        eventDate,
        confidence: 1,
        snapshotHash: createHash('sha256').update(text).digest('hex'),
      },
      {
        target: { ...centre },
        sources: [source],
        snapshots: [{ sourceId: source.id, url: source.url, checkedAt, text }],
      },
    )!
    const parent = track(
      'agent-proposals',
      await payload.create({
        collection: 'agent-proposals',
        user: agent,
        overrideAccess: false,
        data: signal,
      }),
    )
    const review = async (action: 'approve' | 'apply') =>
      reviewProposal(await createLocalReq({ user: editor, locale: 'en' }, payload), parent.id, {
        action,
        expectedUpdatedAt: (await current(parent.id)).updatedAt,
      })
    await review('approve')
    const article = track('content', { id: Number((await review('apply')).targetId) })
    const draft = () =>
      payload.findByID({
        collection: 'content',
        id: article.id,
        depth: 0,
        draft: true,
        locale: 'en',
        fallbackLocale: false,
      })
    const original = await draft()
    expect(original).toMatchObject({ _status: 'draft', excerpt: quote })

    const client = new AgentCMSClient(base, apiKey)
    const run = async () => {
      const result = await runContentAdmin(client, parent.id, async (record) => ({
        sourceId: record.id,
        url: record.url,
        text,
        checkedAt: new Date().toISOString(),
      }))
      track('agent-runs', { id: result.runId })
      if (result.proposalId) track('agent-proposals', { id: result.proposalId })
      return result
    }
    const first = await run()
    expect(first.proposalId).toBeTruthy()
    expect((await run()).proposalId).toBeNull()
    const matching = await payload.find({
      collection: 'agent-proposals',
      depth: 0,
      where: {
        and: [
          { proposalType: { equals: 'news_draft' } },
          { status: { equals: 'pending' } },
          { targetCollection: { equals: 'content' } },
          { targetId: { equals: String(article.id) } },
        ],
      },
    })
    expect(matching.totalDocs).toBe(1)
    const [proposal] = matching.docs
    expect(proposal).toMatchObject({
      id: first.proposalId,
      agentRun: first.runId,
      evidence: { kind: 'content-admin-v1' },
    })
    const { vk, telegram } = z.object({ vk: post, telegram: post }).parse(proposal.diff)
    const canonical = 'https://sealife.info/en/' + original.slug
    expect(vk.to).toContain(title)
    expect(telegram.to).toContain('released two seals')
    expect(vk.to).toContain(canonical)
    expect(telegram.to).toContain(canonical)
    expect(telegram.to).not.toBe(vk.to)

    const path = '/api/agent-proposals/' + proposal.id + '/review'
    const decision = { action: 'approve', expectedUpdatedAt: proposal.updatedAt }
    const denied = await request.post(base + path, {
      headers: { Authorization: 'users API-Key ' + apiKey },
      data: decision,
    })
    expect(denied.status()).toBe(403)
    expect(await denied.json()).toMatchObject({ error: 'editor_required' })
    await login({ page, user })
    await page.goto(base + '/admin/agent-review')
    const card = page.getByRole('article', { name: proposal.summary, exact: true })
    await expect(card.getByRole('textbox', { name: 'VK', exact: true })).toHaveValue(vk.to)
    await expect(card.getByRole('textbox', { name: 'Telegram', exact: true })).toHaveValue(
      telegram.to,
    )
    await expect(card.getByRole('button', { name: 'Approve', exact: true })).toBeEnabled()
    const foreign = await page.request.post(base + path, {
      headers: { Origin: 'https://other.example' },
      data: decision,
    })
    expect(foreign.status()).toBe(403)
    expect((await current(proposal.id)).status).toBe('pending')
    const approve = await page.request.post(base + path, {
      headers: { Origin: base },
      data: decision,
    })
    expect(approve.status()).toBe(200)
    const approved = await current(proposal.id)
    expect(approved.status).toBe('approved')
    expect((await draft()).updatedAt).toBe(original.updatedAt)

    await page.getByRole('combobox', { name: 'Queue status' }).selectOption('approved')
    await expect(card.getByRole('button', { name: 'Apply as draft', exact: true })).toBeEnabled()
    const apply = await page.request.post(base + path, {
      headers: { Origin: base },
      data: { action: 'apply', expectedUpdatedAt: approved.updatedAt },
    })
    expect(apply.status()).toBe(200)
    expect(await apply.json()).toMatchObject({ status: 'applied', targetId: article.id })
    expect(await current(proposal.id)).toMatchObject({
      status: 'applied',
      targetId: String(article.id),
    })
    const updated = await draft()
    expect(updated).toMatchObject({
      slug: original.slug,
      title,
      type: 'news',
      topics: expect.arrayContaining(['rescue']),
      crossLink: { rescueCenter: centre.id },
      sources: [source.id],
      _status: 'draft',
    })
    const link = (text: string, url: string) =>
      expect.objectContaining({
        type: 'link',
        fields: expect.objectContaining({ url }),
        children: expect.arrayContaining([expect.objectContaining({ type: 'text', text })]),
      })
    const nodes = updated.body?.root.children.flatMap((block) =>
      Array.isArray(block.children) ? block.children : [],
    )
    expect(nodes).toEqual(
      expect.arrayContaining([
        link('More rescue news', 'https://sealife.info/en/news?topic=rescue'),
        link('Read the original report', source.url),
      ]),
    )
    expect(updated.publishedAt).toBeFalsy()
    const ru = await payload.findByID({
      collection: 'content',
      id: article.id,
      draft: true,
      locale: 'ru',
      fallbackLocale: false,
    })
    expect(ru.title).toBeFalsy()
    const published = await payload.find({
      collection: 'content',
      where: { id: { equals: article.id } },
      overrideAccess: false,
      draft: false,
    })
    expect(published.totalDocs).toBe(0)
  } finally {
    for (const record of created.reverse()) await payload.delete(record)
  }
})

import { createHash, randomUUID } from 'node:crypto'
import { createLocalReq, getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, expect, it } from 'vitest'
import config from '@/payload.config'
import type { AgentProposal, User } from '@/payload-types'
import { prepareResearcherNews } from '@/agents/researcherNews'
import { reviewProposal } from '@/agents/reviewService'

let payload: Payload
let editor: User
let agent: User
const proposals: number[] = []
const centres: number[] = []
const sources: number[] = []
const articles: number[] = []

beforeAll(async () => {
  payload = await getPayload({ config })
  const staff = (role: 'agent' | 'editor') =>
    payload.create({
      collection: 'users',
      data: { role, email: `news-${randomUUID()}@test.local`, password: randomUUID() },
    })
  editor = await staff('editor')
  agent = await staff('agent')
}, 120_000)

afterAll(async () => {
  if (!payload) return
  for (const id of proposals) await payload.delete({ collection: 'agent-proposals', id })
  for (const id of articles) await payload.delete({ collection: 'content', id })
  for (const id of centres) await payload.delete({ collection: 'rescue-centers', id })
  for (const id of sources) await payload.delete({ collection: 'sources', id })
  if (editor) await payload.delete({ collection: 'users', id: editor.id })
  if (agent) await payload.delete({ collection: 'users', id: agent.id })
  await payload.db.destroy?.()
}, 120_000)

async function fixture(now = new Date()) {
  const website = `https://${randomUUID()}.example/`
  const centre = await payload.create({
    collection: 'rescue-centers',
    draft: true,
    data: {
      name: 'Harbour Rescue Centre',
      country: 'Test',
      website,
      slug: `news-${randomUUID()}`,
      _status: 'draft',
    },
  })
  centres.push(centre.id)
  const source = await payload.create({
    collection: 'sources',
    data: { url: website + 'updates', type: 'official', trustLevel: 0.99 },
  })
  sources.push(source.id)
  const checkedAt = now.toISOString()
  const eventDate = checkedAt.slice(0, 10)
  const quote = `On ${eventDate}, Harbour Rescue Centre released two seals.`
  const text = quote + ' More updates.'
  const prepared = prepareResearcherNews(
    {
      schemaVersion: 1,
      proposalType: 'news_draft',
      locale: 'en',
      targetId: String(centre.id),
      sourceId: source.id,
      quote,
      eventDate,
      confidence: 1,
      snapshotHash: createHash('sha256').update(text, 'utf8').digest('hex'),
    },
    {
      target: { ...centre },
      sources: [source],
      snapshots: [{ sourceId: source.id, url: source.url, checkedAt, text }],
    },
    now,
  )!
  const queue = async () => {
    const doc = await payload.create({
      collection: 'agent-proposals',
      user: agent,
      overrideAccess: false,
      data: prepared,
      depth: 0,
    })
    proposals.push(doc.id)
    return doc
  }
  return { queue, prepared, centre, source, checkedAt, quote }
}

const current = (id: number) => payload.findByID({ collection: 'agent-proposals', id, depth: 0 })
async function act(doc: AgentProposal, action: string, user = editor, notes = '') {
  const req = await createLocalReq({ user, locale: 'ru' }, payload)
  return reviewProposal(req, doc.id, { action, expectedUpdatedAt: doc.updatedAt, notes })
}

it('allows editor approval and one EN-only draft, retaining the centre link and evidence', async () => {
  const { queue, centre, source, checkedAt, quote } = await fixture()
  const pending = await queue()
  await expect(act(pending, 'approve', agent)).rejects.toMatchObject({ status: 403 })
  await expect(act(pending, 'apply')).rejects.toMatchObject({ code: 'approved_proposal_required' })
  await expect(act(pending, 'edit')).rejects.toMatchObject({ code: 'news_edit_unsupported' })
  await act(pending, 'approve')
  const approved = await current(pending.id)
  const applied = await act(approved, 'apply')
  const id = Number(applied.targetId)
  articles.push(id)
  await expect(act(approved, 'apply')).resolves.toEqual(applied)
  await expect(act(await current(pending.id), 'reject')).rejects.toMatchObject({
    code: 'already_applied',
  })
  const draft = await payload.findByID({
    collection: 'content',
    id,
    depth: 0,
    locale: 'en',
    draft: true,
  })
  expect(draft).toMatchObject({
    type: 'news',
    excerpt: quote,
    _status: 'draft',
    sources: [source.id],
    crossLink: { rescueCenter: centre.id },
    provenance: {
      aiAssisted: true,
      aiChecked: true,
      aiTranslated: false,
      humanReviewed: false,
      sourceVerified: false,
      lastAgentCheckedAt: checkedAt,
    },
  })
  expect(JSON.stringify(draft.body)).toContain(quote)
  expect(draft.publishedAt).toBeFalsy()
  const ru = await payload.findByID({
    collection: 'content',
    id,
    draft: true,
    locale: 'ru',
    fallbackLocale: false,
  })
  expect(ru.title).toBeFalsy()
  const visible = await payload.find({
    collection: 'content',
    where: { id: { equals: id } },
    draft: false,
    overrideAccess: false,
  })
  expect(visible.totalDocs).toBe(0)
  expect(await current(pending.id)).toMatchObject({
    status: 'applied',
    targetCollection: 'content',
    targetId: String(id),
    evidence: { centerId: centre.id, appliedTargetId: id },
  })
  const original = await payload.findByID({
    collection: 'rescue-centers',
    id: centre.id,
    draft: true,
  })
  expect(original.updatedAt).toBe(centre.updatedAt)
}, 60_000)

it.each(['summary', 'diff', 'quoteHash', 'snapshotHash', 'url'])(
  'blocks an altered %s at approval but still allows rejection',
  async (field) => {
    const { prepared, queue } = await fixture()
    if (field === 'summary') prepared.summary += ' Updated.'
    if (field === 'diff') prepared.diff.lead.to += ' Updated.'
    if (field === 'quoteHash') prepared.evidence.claims[0].quoteHash = 'a'.repeat(64)
    if (field === 'snapshotHash') prepared.evidence.sources[0].snapshotHash = 'a'.repeat(64)
    if (field === 'url') prepared.evidence.sources[0].url += '/other'
    const pending = await queue()
    await expect(act(pending, 'approve')).rejects.toMatchObject({ code: 'invalid_news_entry' })
    await expect(act(pending, 'reject')).resolves.toMatchObject({ status: 'rejected' })
  },
  30_000,
)

it.each(['source', 'trust', 'centre'])(
  'rechecks %s at apply and rolls back on change',
  async (field) => {
    const { queue, centre, source } = await fixture()
    const pending = await queue()
    await act(pending, 'approve')
    const approved = await current(pending.id)
    if (field === 'centre') {
      await payload.update({
        collection: 'rescue-centers',
        id: centre.id,
        draft: true,
        data: { country: 'Changed' },
      })
    } else {
      await payload.update({
        collection: 'sources',
        id: source.id,
        data: field === 'trust' ? { trustLevel: 0.98 } : { url: source.url + '/changed' },
      })
    }
    await expect(act(approved, 'apply')).rejects.toMatchObject({ code: 'invalid_news_entry' })
    expect((await current(approved.id)).status).toBe('approved')
    const result = await payload.find({
      collection: 'content',
      draft: true,
      where: { 'crossLink.rescueCenter': { equals: centre.id } },
    })
    expect(result.totalDocs).toBe(0)
  },
  30_000,
)

it('allows an editor to reject a stale approved signal without losing its approval history', async () => {
  const { queue, prepared, centre, source } = await fixture()
  const pending = await queue()
  await act(pending, 'approve')
  const approved = await current(pending.id)
  await payload.update({
    collection: 'sources',
    id: source.id,
    data: { url: source.url + '/correction' },
  })
  await expect(act(approved, 'apply')).rejects.toMatchObject({ code: 'invalid_news_entry' })
  await expect(act(approved, 'reject', agent)).rejects.toMatchObject({ code: 'editor_required' })
  await expect(
    act({ ...approved, updatedAt: '2000-01-01T00:00:00.000Z' }, 'reject'),
  ).rejects.toMatchObject({ code: 'proposal_changed' })

  const notes = 'The source URL changed after approval.'
  await expect(act(approved, 'reject', editor, notes)).resolves.toMatchObject({
    status: 'rejected',
  })
  const rejected = await current(pending.id)
  expect(rejected).toMatchObject({
    status: 'rejected',
    reviewerNotes: notes,
    evidence: {
      reviewHistory: [
        { action: 'approve', actorId: editor.id, signalHash: prepared.evidence.signalHash },
        {
          action: 'reject',
          actorId: editor.id,
          at: expect.any(String),
          notes,
          diff: approved.diff,
        },
      ],
    },
  })
  await expect(act(rejected, 'apply')).rejects.toMatchObject({ code: 'approved_proposal_required' })
  await expect(act(rejected, 'reject')).rejects.toMatchObject({ code: 'pending_proposal_required' })
  const drafts = await payload.find({
    collection: 'content',
    draft: true,
    where: { 'crossLink.rescueCenter': { equals: centre.id } },
  })
  expect(drafts.totalDocs).toBe(0)
}, 60_000)

it('refuses expired evidence and a status change without a recorded approval', async () => {
  const old = await fixture(new Date(Date.now() - 25 * 60 * 60 * 1000))
  await expect(act(await old.queue(), 'approve')).rejects.toMatchObject({
    code: 'invalid_news_entry',
  })
  const { queue } = await fixture()
  const pending = await queue()
  const changed = await payload.update({
    collection: 'agent-proposals',
    id: pending.id,
    data: { status: 'approved' },
    user: editor,
    overrideAccess: false,
  })
  await expect(act(changed, 'apply')).rejects.toMatchObject({ code: 'invalid_news_entry' })
}, 30_000)

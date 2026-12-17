import { createHash, randomUUID } from 'node:crypto'
import { createLocalReq, getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, expect, it } from 'vitest'
import config from '@/payload.config'
import type { AgentProposal, User } from '@/payload-types'
import { queueContentAdmin } from '@/agents/contentAdminReview'
import { prepareResearcherNews } from '@/agents/researcherNews'
import { reviewProposal } from '@/agents/reviewService'

let payload: Payload
let editor: User
let agent: User
const proposals: number[] = []
const runs: number[] = []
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
  for (const id of runs) await payload.delete({ collection: 'agent-runs', id })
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

async function preparedDraft() {
  const item = await fixture()
  const lead = await item.queue()
  await act(lead, 'approve')
  const applied = await act(await current(lead.id), 'apply')
  const id = Number(applied.targetId)
  articles.push(id)
  const read = () =>
    payload.findByID({ collection: 'content', id, locale: 'en', draft: true, depth: 0 })
  const initial = await read()
  const run = await payload.create({
    collection: 'agent-runs',
    user: agent,
    overrideAccess: false,
    data: {
      agentName: 'content_admin',
      status: 'running',
      logs: { ownerId: agent.id, parentId: lead.id },
    },
  })
  runs.push(run.id)
  const body = {
    runId: run.id,
    checkedAt: new Date().toISOString(),
    snapshotHash: item.prepared.evidence.sources[0].snapshotHash,
    expectedUpdatedAt: initial.updatedAt,
  }
  async function submit(input = body, actor = agent) {
    const req = await createLocalReq({ user: { ...actor, collection: 'users' } }, payload)
    const result = await queueContentAdmin(req, lead.id, input)
    if (result.proposalId) proposals.push(result.proposalId)
    return result.proposalId
  }
  return { ...item, id, initial, read, body, submit, parentId: lead.id }
}

it('serializes competing runs and updates the approved stub exactly once, with no publication', async () => {
  const { submit, body, initial, id, read, parentId } = await preparedDraft()
  await expect(submit(body, editor)).rejects.toMatchObject({ status: 403 })
  await expect(submit({ ...body, snapshotHash: 'f'.repeat(64) })).rejects.toThrow('target_changed')
  const report = (status: 'failed' | 'success') =>
    payload.update({
      collection: 'agent-runs',
      id: body.runId,
      user: agent,
      overrideAccess: false,
      data: { status, logs: { ownerId: agent.id, parentId, proposalId: null } },
    })
  await expect(report('success')).rejects.toThrow()
  const pids = await Promise.all([submit(), submit()])
  expect(pids.filter(Boolean)).toHaveLength(1)
  const pid = pids.find((p) => p !== null)!
  await expect(report('failed')).rejects.toThrow()
  expect(await payload.findByID({ collection: 'agent-runs', id: body.runId })).toMatchObject({
    status: 'success',
    proposalsCreated: 1,
    cost: 0,
    logs: { ownerId: agent.id, parentId, proposalId: pid },
  })
  const proposal = await current(pid)
  expect(proposal.status).toBe('pending')
  expect(await read()).toEqual(initial)
  await expect(act(proposal, 'approve', agent)).rejects.toThrow('editor_required')
  await expect(act(proposal, 'apply')).rejects.toThrow('approved_proposal_required')
  await expect(act(proposal, 'edit')).rejects.toThrow('news_edit_unsupported')
  await act(proposal, 'approve')
  const approved = await current(pid)
  await expect(
    payload.update({
      collection: 'agent-proposals',
      id: pid,
      user: editor,
      data: { diff: { title: 'forged' } },
    }),
  ).rejects.toThrow()
  const results = await Promise.all([act(approved, 'apply'), act(approved, 'apply')])
  expect(results.map((r) => Number(r.targetId))).toEqual([id, id])
  expect(await read()).toMatchObject({
    id,
    slug: initial.slug,
    title: 'Harbour Rescue Centre releases two seals',
    topics: ['rescue'],
    _status: 'draft',
    provenance: { humanReviewed: false, aiAssisted: true, sourceVerified: false },
  })
  const live = await payload.find({
    collection: 'content',
    where: { id: { equals: id } },
    draft: false,
    overrideAccess: false,
  })
  expect(live.totalDocs).toBe(0)
}, 120000)

it('keeps pack imports isolated from single-news runs and their owner', async () => {
  const run = await payload.create({
    collection: 'agent-runs',
    user: agent,
    overrideAccess: false,
    data: { agentName: 'content_admin', status: 'running', logs: { event: 'editorial-pack' } },
  })
  runs.push(run.id)
  expect(run.logs).toEqual({ event: 'editorial-pack', ownerId: agent.id })
  const finish = (
    logs: Record<string, string | number | boolean | null>,
    status: 'failed' | 'success' = 'success',
  ) =>
    payload.update({
      collection: 'agent-runs',
      id: run.id,
      user: agent,
      overrideAccess: false,
      data: { status, logs, proposalsCreated: 2 },
    })
  await expect(
    finish({ ownerId: agent.id, parentId: 1, proposalId: null }, 'failed'),
  ).rejects.toThrow()
  await expect(finish({ event: 'queued', skipped: 3, body: 'unexpected' })).rejects.toThrow()
  expect(await finish({ event: 'queued', skipped: 3 })).toMatchObject({
    status: 'success',
    proposalsCreated: 2,
    logs: { event: 'queued', skipped: 3, ownerId: agent.id },
  })
  await expect(
    finish({ event: 'interrupted', reconciliationRequired: true }, 'failed'),
  ).rejects.toThrow()
}, 120000)

it('allows a failed run to be reported only once, without an invented proposal', async () => {
  const { body, submit, parentId } = await preparedDraft()
  const finish = () =>
    payload.update({
      collection: 'agent-runs',
      id: body.runId,
      user: agent,
      overrideAccess: false,
      data: { status: 'failed', logs: { ownerId: agent.id, parentId, proposalId: null } },
    })
  expect(await finish()).toMatchObject({ status: 'failed', proposalsCreated: 0 })
  await expect(finish()).rejects.toThrow()
  await expect(submit()).rejects.toThrow()
}, 120000)

it.each(['stub', 'centre', 'source'] as const)(
  'leaves the draft alone after a change to the %s',
  async (kind) => {
    const { submit, source, centre, read, id } = await preparedDraft()
    const pid = (await submit())!
    await act(await current(pid), 'approve')
    if (kind === 'stub')
      await payload.update({
        collection: 'content',
        locale: 'en',
        id,
        draft: true,
        data: { title: 'Editorial changes', _status: 'draft' },
      })
    if (kind === 'centre')
      await payload.update({
        collection: 'rescue-centers',
        id: centre.id,
        draft: true,
        data: { name: 'Updated Name', _status: 'draft' },
      })
    if (kind === 'source')
      await payload.update({
        collection: 'sources',
        id: source.id,
        user: editor,
        data: { trustLevel: 0.1 },
      })
    const before = await read()
    await expect(act(await current(pid), 'apply')).rejects.toThrow()
    expect(await read()).toEqual(before)
    expect((await current(pid)).status).toBe('approved')
    await act(await current(pid), 'reject')
    expect((await current(pid)).status).toBe('rejected')
  },
  120000,
)

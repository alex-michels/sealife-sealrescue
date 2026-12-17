import { randomUUID } from 'node:crypto'
import { createLocalReq, getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, expect, it } from 'vitest'
import config from '@/payload.config'
import { rich } from '@/content/rich'
import { prepareTranslation, enqueueTranslation } from '@/agents/translationReview'
import { reviewProposal } from '@/agents/reviewService'
import type { User } from '@/payload-types'

let payload: Payload
let editor: User, agent: User
let sourceId: number, termId: number
const url = 'https://example.org/' + randomUUID()
const quote = 'Harbour seals are resting.'
const prefix = 'translation-agent-' + randomUUID()
const runs: number[] = []
const targets: number[] = []
const local = (user: User) => createLocalReq({ user: { ...user, collection: 'users' } }, payload)
const readProposal = (id: number) =>
  payload.findByID({ collection: 'agent-proposals', id, depth: 0 })

beforeAll(async () => {
  payload = await getPayload({ config })
  const account = (role: 'editor' | 'agent') =>
    payload.create({
      collection: 'users',
      data: { role, email: randomUUID() + '@test.local', password: randomUUID() },
    })
  editor = await account('editor')
  agent = await account('agent')
  sourceId = (
    await payload.create({
      collection: 'sources',
      user: editor,
      data: { url, type: 'official', trustLevel: 0.9 },
    })
  ).id
  termId = (
    await payload.create({
      collection: 'glossary',
      locale: 'en',
      data: { category: 'term', source: 'Обыкновенный тюлень', translation: 'Harbour seal' },
    })
  ).id
}, 120000)

afterAll(async () => {
  if (!payload) return
  try {
    if (targets.length)
      await payload.delete({
        collection: 'agent-proposals',
        where: {
          and: [
            { proposalType: { equals: 'stale_translation' } },
            { targetId: { in: targets.map(String) } },
          ],
        },
      })
    if (runs.length) await payload.delete({ collection: 'agent-runs', where: { id: { in: runs } } })
    await payload.delete({ collection: 'content', where: { slug: { like: prefix } } })
    if (termId) await payload.delete({ collection: 'glossary', id: termId })
    if (sourceId) await payload.delete({ collection: 'sources', id: sourceId })
    for (const user of [agent, editor])
      if (user) await payload.delete({ collection: 'users', id: user.id })
  } finally {
    await payload.db.destroy?.()
  }
}, 120000)

async function fixture() {
  const { id } = await payload.create({
    collection: 'content',
    locale: 'en',
    data: {
      type: 'article',
      slug: prefix + '-' + randomUUID(),
      title: 'Harbour seal',
      body: rich([quote]),
      sources: [sourceId],
      provenance: {
        humanReviewed: true,
        reviewedBy: editor.id,
        reviewedAt: new Date().toISOString(),
      },
      _status: 'published',
    },
  })
  targets.push(id)
  const { id: runId } = await payload.create({
    collection: 'agent-runs',
    req: await local(agent),
    overrideAccess: false,
    data: { agentName: 'translator', status: 'running' },
  })
  runs.push(runId)
  const input = await prepareTranslation(await local(agent), id)
  const term = input?.segments[0].hints.find(
    (hint) => hint.english.toLowerCase() === 'harbour seal',
  )
  expect(term?.options.map((option) => option.russian)).toContain('Обыкновенный тюлень')
  const candidate = {
    revision: input!.revision,
    snapshots: [{ sourceId, url, text: quote, checkedAt: new Date().toISOString() }],
    segments: input!.segments.map(({ id }) => ({
      id,
      text: id === 'title' ? 'Обыкновенный тюлень' : 'Тюлени отдыхают.',
      sourceId,
      quote,
    })),
  }
  async function queue(data = candidate) {
    return (await enqueueTranslation(await local(agent), id, runId, data)).proposalId
  }
  return { id, candidate, queue }
}

async function act(id: number, action: string, user = editor) {
  const doc = await readProposal(id)
  return reviewProposal(await local(user), id, { action, expectedUpdatedAt: doc.updatedAt })
}

it('queues once, binds approval to the reviewed revision and applies only a RU draft', async () => {
  const { id, queue } = await fixture()
  const queued = await Promise.all([queue(), queue()])
  const proposalId = queued.find((value) => value !== null)!
  expect(queued.filter(Boolean)).toHaveLength(1)
  expect(await prepareTranslation(await local(agent), id)).toBeNull()
  const doc = await readProposal(proposalId)
  expect(doc.status).toBe('pending')
  await expect(act(proposalId, 'approve', agent)).rejects.toThrow('editor_required')
  await expect(act(proposalId, 'apply')).rejects.toThrow('target_changed')
  await expect(act(proposalId, 'edit')).rejects.toThrow('invalid_translation')
  await expect(
    payload.update({
      collection: 'agent-proposals',
      id: proposalId,
      user: editor,
      data: { status: 'approved' },
    }),
  ).rejects.toThrow()
  await act(proposalId, 'approve')
  await expect(
    payload.update({
      collection: 'agent-proposals',
      id: proposalId,
      user: editor,
      data: { targetId: '123' },
    }),
  ).rejects.toThrow()
  const results = await Promise.all([act(proposalId, 'apply'), act(proposalId, 'apply')])
  expect(results.every((r) => r.status === 'applied')).toBe(true)
  const read = (locale: 'en' | 'ru', draft = true) =>
    payload.findByID({ collection: 'content', locale, id, depth: 0, draft, fallbackLocale: false })
  expect(await read('ru')).toMatchObject({
    title: 'Обыкновенный тюлень',
    _status: 'draft',
    translationStatus: 'current',
    provenance: { aiTranslated: true, humanReviewed: false },
  })
  expect((await read('ru')).body?.root.children).toEqual(rich(['Тюлени отдыхают.']).root.children)
  expect(await read('en')).toMatchObject({
    title: 'Harbour seal',
    provenance: { humanReviewed: true, reviewedBy: editor.id },
  })
  expect((await read('en', false))._status).toBe('published')
  expect((await read('ru', false)).title).toBeFalsy()
  expect(await prepareTranslation(await local(agent), id)).toBeNull()
  expect((await readProposal(proposalId)).evidence).toMatchObject({
    reviewHistory: [{ action: 'approve' }, { action: 'apply' }],
  })
}, 120000)

it.each(['en', 'ru', 'glossary', 'source'] as const)(
  'rejects drift in %s after approval, while allowing rejection',
  async (kind) => {
    const { id, queue } = await fixture()
    const pid = (await queue())!
    await act(pid, 'approve')
    try {
      if (kind === 'source')
        await payload.update({
          collection: 'sources',
          id: sourceId,
          user: editor,
          data: { trustLevel: 0.3 },
        })
      else if (kind === 'glossary')
        await payload.update({
          collection: 'glossary',
          id: termId,
          locale: 'ru',
          data: { note: 'Уточнить контекст' },
        })
      else
        await payload.update({
          collection: 'content',
          locale: kind,
          id,
          draft: true,
          data: { title: 'Editorial change', _status: 'draft' },
        })
      await expect(act(pid, 'apply')).rejects.toThrow('target_changed')
      expect((await readProposal(pid)).status).toBe('approved')
      expect((await act(pid, 'reject')).status).toBe('rejected')
      const doc = await payload.findByID({
        collection: 'content',
        id,
        locale: 'ru',
        draft: true,
        fallbackLocale: false,
      })
      expect(doc.title).not.toBe('Обыкновенный тюлень')
    } finally {
      if (kind === 'source')
        await payload.update({
          collection: 'sources',
          id: sourceId,
          user: editor,
          data: { trustLevel: 0.9 },
        })
    }
  },
  120000,
)

it('rejects a fabricated quote, stale evidence, and a tampered target without leaving a pending item', async () => {
  const { id, queue, candidate } = await fixture()
  await expect(
    queue({
      ...candidate,
      segments: candidate.segments.map((s) => ({ ...s, quote: 'This is not in the snapshot.' })),
    }),
  ).rejects.toThrow()
  await expect(
    queue({
      ...candidate,
      snapshots: [{ ...candidate.snapshots[0], checkedAt: '2000-01-01T00:00:00.000Z' }],
    }),
  ).rejects.toThrow()
  await expect(
    queue({
      ...candidate,
      segments: candidate.segments.map((s) => ({ ...s, text: 'Подмена 123' })),
    }),
  ).rejects.toThrow()
  await expect(
    payload.create({
      collection: 'agent-proposals',
      user: agent,
      overrideAccess: false,
      data: {
        summary: 'forged',
        status: 'pending',
        proposalType: 'stale_translation',
        sources: [sourceId],
        targetId: String(id),
      },
    }),
  ).rejects.toThrow()
  expect(await prepareTranslation(await local(agent), id)).not.toBeNull()
}, 120000)

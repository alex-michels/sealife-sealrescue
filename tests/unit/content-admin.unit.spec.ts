import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rich } from '@/content/rich'
import { AgentCMSClient } from '@/agents/cmsClient'
import { assertNewsStub, runContentAdmin } from '@/agents/contentAdmin'
import { prepareResearcherNews } from '@/agents/researcherNews'

const now = '2026-12-16T13:00:00.000Z'
const checkedAt = '2026-12-16T11:00:00.000Z'
const eventDate = '2026-12-15'
const center = { id: 21, name: 'Test Rescue', website: 'https://rescue.example/' }
const source = {
  id: 16,
  url: center.website + 'updates',
  type: 'official' as const,
  trustLevel: 0.96,
}
const quote = `On ${eventDate}, ${center.name} released two seals.`
const text = 'News\n' + quote + ' More updates.'
const snapshotHash = createHash('sha256').update(text).digest('hex')
const snapshot = { sourceId: source.id, url: source.url, text, checkedAt: now }
const signal = prepareResearcherNews(
  {
    schemaVersion: 1,
    proposalType: 'news_draft',
    locale: 'en',
    targetId: String(center.id),
    sourceId: source.id,
    quote,
    eventDate,
    confidence: 1,
    snapshotHash,
  },
  { target: center, sources: [source], snapshots: [{ ...snapshot, checkedAt }] },
  new Date(now),
)!
const ownerId = 14
const parentId = 26
const runId = 39
const proposalId = 66
const articleId = 73
const action = { at: checkedAt, actorId: 7, diff: signal.diff }
const reviewHistory = [
  { ...action, action: 'approve', signalHash: signal.evidence.signalHash },
  { ...action, action: 'apply' },
]
const evidence = { ...signal.evidence, reviewHistory, appliedTargetId: articleId }
const parent = { ...signal, id: parentId, status: 'applied', targetId: String(articleId), evidence }
const stub = {
  id: articleId,
  type: 'news',
  slug: `rescue-news-${eventDate}-${parentId}`,
  title: `${center.name} · ${eventDate}`,
  excerpt: quote,
  body: rich([quote]),
  sources: [source.id],
  crossLink: { rescueCenter: center.id },
  topics: [],
  publishedAt: null,
  _status: 'draft',
  updatedAt: '2026-12-16T11:30:00.000Z',
}
const origin = 'https://cms.example'
const secret = 'fixture-content-admin-key'
const enqueue = `POST /api/content-admin/${parentId}`
const finish = `PATCH /api/agent-runs/${runId}`

function setup(
  config: {
    role?: string
    parent?: unknown
    draft?: unknown
    center?: unknown
    source?: unknown
    post?: () => Response
    auditFailure?: boolean
  } = {},
) {
  const calls: { request: string; data: unknown }[] = []
  const transport = vi.fn<typeof fetch>(async (url, init) => {
    const request = init?.method + ' ' + String(url).slice(origin.length)
    const data: unknown = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ request, data })
    switch (request) {
      case 'GET /api/users/me':
        return Response.json({ user: { id: ownerId, role: config.role ?? 'agent' } })
      case 'POST /api/agent-runs':
        return Response.json({ doc: { id: runId } })
      case `GET /api/agent-proposals/${parentId}?depth=0`:
        return Response.json(config.parent ?? parent)
      case `GET /api/content/${articleId}?draft=true&locale=en&depth=0&fallback-locale=none`:
        return Response.json(config.draft ?? stub)
      case `GET /api/rescue-centers/${center.id}?draft=true&locale=en&depth=0`:
        return Response.json(config.center ?? center)
      case `GET /api/sources/${source.id}?depth=0`:
        return Response.json(config.source ?? source)
      case enqueue:
        return config.post?.() ?? Response.json({ proposalId })
      case finish:
        return Response.json({}, { status: config.auditFailure ? 503 : 200 })
      default:
        throw new Error('Unexpected request')
    }
  })
  const client = new AgentCMSClient(origin, secret, transport)
  const fetchSource = vi.fn<Parameters<typeof runContentAdmin>[2]>().mockResolvedValue(snapshot)
  const run = (id = parentId) => runContentAdmin(client, id, fetchSource)
  const posts = () => calls.filter(({ request }) => request === enqueue)
  return { calls, transport, fetchSource, run, posts }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(now))
})
afterEach(() => {
  vi.useRealTimers()
})

describe('M3-T01 · Content Admin', () => {
  it('refetches the reviewed source and sends only identifiers and verification metadata', async () => {
    const { run, calls, transport, fetchSource, posts } = setup()
    await expect(run()).resolves.toEqual({ runId, proposalId })
    expect(fetchSource.mock.calls).toEqual([[source]])
    expect(calls[1]).toEqual({
      request: 'POST /api/agent-runs',
      data: {
        agentName: 'content_admin',
        status: 'running',
        startedAt: now,
        cost: 0,
        logs: { ownerId, parentId },
      },
    })
    expect(posts()).toEqual([
      {
        request: enqueue,
        data: { runId, checkedAt: now, snapshotHash, expectedUpdatedAt: stub.updatedAt },
      },
    ])
    expect(calls.at(-1)?.request).toBe(enqueue)
    expect(calls.filter(({ request }) => !request.startsWith('GET '))).toHaveLength(2)
    for (const [url, init] of transport.mock.calls) {
      expect(new URL(String(url)).origin).toBe(origin)
      expect(new Headers(init?.headers).get('authorization')).toBe('users API-Key ' + secret)
      expect(init?.redirect).toBe('error')
    }
    for (const value of [quote, source.url, secret])
      expect(JSON.stringify(calls)).not.toContain(value)
  })

  it('honors server-side deduplication', async () => {
    const { run, calls, posts } = setup({ post: () => Response.json({ proposalId: null }) })
    await expect(run()).resolves.toEqual({ runId, proposalId: null })
    expect(posts()).toHaveLength(1)
    expect(calls.at(-1)?.request).toBe(enqueue)
  })

  it('rejects invalid IDs before HTTP and human accounts before creating a run', async () => {
    const { run, calls } = setup({ role: 'admin' })
    for (const id of [-1, 0, 0.5, Number.MAX_SAFE_INTEGER + 1])
      await expect(run(id)).rejects.toThrow('invalid_parent')
    expect(calls).toHaveLength(0)
    await expect(run()).rejects.toThrow('agent_account_required')
    expect(calls.map((row) => row.request)).toEqual(['GET /api/users/me'])
  })

  it.each([
    { id: 74 },
    { _status: 'published' },
    { type: 'article' },
    { topics: ['rescue'] },
    { publishedAt: now },
    { title: 'Edited' },
    { excerpt: 'Edited' },
    { body: rich([quote, 'Edited']) },
    { slug: 'edited' },
    { crossLink: { rescueCenter: 8 } },
    { sources: [source.id, 17] },
  ])('refuses to overwrite a changed stub %#', (patch) => {
    expect(() =>
      assertNewsStub(
        { ...stub, ...patch },
        {
          id: articleId,
          parentId,
          eventDate,
          name: center.name,
          quote,
          sourceId: source.id,
          centerId: center.id,
        },
      ),
    ).toThrow('news_stub_changed')
  })

  it.each([
    { parent: { ...parent, id: parentId + 1 } },
    { parent: { ...parent, status: 'approved' } },
    { parent: { ...parent, targetId: '44' } },
    { parent: { ...parent, sources: [source.id, 17] } },
    { parent: { ...parent, evidence: { ...evidence, kind: 'other' } } },
    { parent: { ...parent, evidence: { ...evidence, reviewHistory: [] } } },
    { parent: { ...parent, evidence: { ...evidence, claims: [] } } },
    {
      parent: {
        ...parent,
        evidence: { ...evidence, sources: [...evidence.sources, ...evidence.sources] },
      },
    },
    { parent: { ...parent, diff: { ...signal.diff, extra: true } } },
    { parent: { ...parent, confidence: 1 } },
    { draft: { ...stub, excerpt: 'A new lead' } },
    { center: { ...center, country: 'Changed' } },
    { source: { ...source, id: 95 } },
    { source: { ...source, trustLevel: 0.4 } },
    { source: { ...source, url: source.url + '/moved' } },
  ])('refuses a stale or unrelated input before network verification %#', async (config) => {
    const { run, fetchSource, posts, calls } = setup(config)
    await expect(run()).rejects.toThrow('failed_check_queue')
    expect(fetchSource).not.toHaveBeenCalled()
    expect(posts()).toHaveLength(0)
    expect(calls.at(-1)).toMatchObject({ request: finish, data: { status: 'failed' } })
  })

  it.each([
    { ...snapshot, text: quote },
    { ...snapshot, sourceId: source.id + 1 },
    { ...snapshot, url: source.url + '/moved' },
    { ...snapshot, checkedAt: '2026-12-16T10:59:59.000Z' },
    { ...snapshot, checkedAt: '2026-12-16T13:00:01.000Z' },
  ])('rejects a changed or invalid fresh observation %#', async (fresh) => {
    const { run, fetchSource, posts } = setup()
    fetchSource.mockResolvedValue(fresh)
    await expect(run()).rejects.toThrow('failed_check_queue')
    expect(posts()).toHaveLength(0)
  })

  it('does not renew the original TTL when the source is fetched again', async () => {
    const { run, fetchSource, posts } = setup()
    fetchSource.mockImplementation(async () => {
      const late = '2026-12-17T11:00:01.000Z'
      vi.setSystemTime(new Date(late))
      return { ...snapshot, checkedAt: late }
    })
    await expect(run()).rejects.toThrow('failed_check_queue')
    expect(fetchSource).toHaveBeenCalledTimes(1)
    expect(posts()).toHaveLength(0)
  })

  it('keeps network errors and source bodies out of the audit log', async () => {
    const { run, fetchSource, calls, posts } = setup()
    fetchSource.mockRejectedValue(new Error(secret + source.url + text))
    await expect(run()).rejects.toThrow(/^run_39_failed_check_queue$/)
    expect(posts()).toHaveLength(0)
    expect(calls.at(-1)?.data).toEqual({
      status: 'failed',
      finishedAt: now,
      logs: { ownerId, parentId, proposalId: null },
    })
  })

  it.each([
    () => {
      throw new Error(secret)
    },
    () => Response.json({ proposalId: -1 }),
    () => Response.json({ error: secret }, { status: 503 }),
  ])(
    'does not replay a possibly committed POST even when the audit is unavailable %#',
    async (post) => {
      const { run, calls, posts } = setup({ post, auditFailure: true })
      await expect(run()).rejects.toThrow('failed_check_queue')
      expect(posts()).toHaveLength(1)
      expect(calls.at(-1)?.request).toBe(finish)
    },
  )
})

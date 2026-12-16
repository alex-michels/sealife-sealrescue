import { describe, expect, it, vi } from 'vitest'
import { AgentCMSClient } from '@/agents/cmsClient'
import { runTranslator } from '@/agents/translator'

const origin = 'https://cms.example'
const secret = 'fixture-cms-key'
const targetId = 41
const runId = 72
const proposalId = 83
const route = '/api/agent-proposals/translate/' + targetId
const finish = 'PATCH /api/agent-runs/' + runId
const source = { id: 5, type: 'official', trustLevel: 0.9, url: 'https://source.example/article' }
const quote = 'A source excerpt for the editor.'
const snapshot = {
  sourceId: source.id,
  url: source.url,
  checkedAt: '2026-12-16T00:00:00.000Z',
  text: quote + 'x'.repeat(10_000),
}
const input = {
  revision: 'a'.repeat(64),
  segments: [{ id: 'title', text: 'Article title', hints: [] }],
  sources: [source],
}
const candidate = {
  segments: [{ id: 'title', text: 'Заголовок статьи', sourceId: source.id, quote }],
}

type Options = Parameters<typeof runTranslator>[2]

function setup(
  config: {
    role?: string
    read?: unknown
    enqueue?: () => Response
    failLog?: boolean
  } = {},
) {
  const calls: { request: string; data: unknown }[] = []
  const transport = vi.fn<typeof fetch>(async (url, init) => {
    const request = init?.method + ' ' + new URL(String(url)).pathname
    const data: unknown = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ request, data })
    if (request === 'GET /api/users/me')
      return Response.json({ user: { id: 12, role: config.role ?? 'agent' } })
    if (request === 'POST /api/agent-runs') return Response.json({ doc: { id: runId } })
    if (request === 'GET ' + route)
      return Response.json(config.read === undefined ? input : config.read)
    if (request === 'POST ' + route) return config.enqueue?.() ?? Response.json({ proposalId })
    if (request === finish) return Response.json({}, { status: config.failLog ? 503 : 200 })
    throw new Error('Unexpected request')
  })
  const client = new AgentCMSClient(origin, secret, transport)
  const fetchSource = vi.fn<Options['fetchSource']>().mockResolvedValue(snapshot)
  const translate = vi.fn<Options['translate']>().mockResolvedValue(candidate)
  const run = (id = targetId) => runTranslator(client, id, { fetchSource, translate })
  const posts = () => calls.filter(({ request }) => request === 'POST ' + route)
  return { calls, transport, fetchSource, translate, run, posts }
}

const interrupted = {
  request: finish,
  data: { status: 'failed', logs: { event: 'interrupted', targetId, proposalId: null } },
}

describe('M3-T02 · translator worker', () => {
  it('links the authenticated run to a single proposal and keeps credentials inside the CMS', async () => {
    const { run, calls, transport, fetchSource, translate } = setup()
    await expect(run()).resolves.toEqual({ runId, event: 'queued', proposalId })
    const text = snapshot.text.slice(0, 10_000)
    expect(fetchSource.mock.calls).toEqual([[source]])
    expect(translate.mock.calls).toEqual([
      [{ segments: input.segments, sources: [{ id: source.id, text }] }],
    ])
    expect(calls).toEqual([
      { request: 'GET /api/users/me', data: undefined },
      { request: 'POST /api/agent-runs', data: { agentName: 'translator', status: 'running' } },
      { request: 'GET ' + route, data: undefined },
      {
        request: 'POST ' + route,
        data: {
          runId,
          candidate: { revision: input.revision, ...candidate, snapshots: [{ ...snapshot, text }] },
        },
      },
      {
        request: finish,
        data: { status: 'success', logs: { event: 'queued', targetId, proposalId } },
      },
    ])
    for (const [url, init] of transport.mock.calls) {
      expect(new URL(String(url)).origin).toBe(origin)
      expect(new Headers(init?.headers).get('authorization')).toBe('users API-Key ' + secret)
      expect(init?.redirect).toBe('error')
      expect(String(url) + String(init?.body)).not.toContain(secret)
    }
  })

  it('refuses invalid targets before authenticating and non-agent accounts before creating a run', async () => {
    const { run, calls } = setup({ role: 'editor' })
    for (const id of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])
      await expect(run(id)).rejects.toThrow('invalid_target')
    expect(calls).toHaveLength(0)
    await expect(run()).rejects.toThrow('agent_account_required')
    expect(calls.map((call) => call.request)).toEqual(['GET /api/users/me'])
  })

  it('skips an ineligible record before contacting sources or model', async () => {
    const { run, calls, fetchSource, translate, posts } = setup({ read: null })
    await expect(run()).resolves.toEqual({ runId, event: 'skipped', proposalId: null })
    expect(fetchSource).not.toHaveBeenCalled()
    expect(translate).not.toHaveBeenCalled()
    expect(posts()).toHaveLength(0)
    expect(calls.at(-1)?.data).toEqual({
      status: 'success',
      logs: { event: 'skipped', targetId, proposalId: null },
    })
  })

  it('honors model abstention without serializing any source text in the log', async () => {
    const { run, calls, translate, posts } = setup()
    translate.mockResolvedValue(null)
    await expect(run()).resolves.toEqual({ runId, event: 'abstained', proposalId: null })
    expect(posts()).toHaveLength(0)
    expect(calls.at(-1)?.data).toEqual({
      status: 'success',
      logs: { event: 'abstained', targetId, proposalId: null },
    })
  })

  it('treats a server-side duplicate as skipped even after producing a candidate', async () => {
    const { run, posts } = setup({ enqueue: () => Response.json({ proposalId: null }) })
    await expect(run()).resolves.toEqual({ runId, event: 'skipped', proposalId: null })
    expect(posts()).toHaveLength(1)
  })

  it.each([
    { ...input, revision: 'invalid' },
    { ...input, sources: [{ ...source, trustLevel: 0.5 }] },
    { ...input, sources: [source, source] },
  ])('stops before fetching malformed or untrusted input %#', async (read) => {
    const { run, calls, fetchSource, translate, posts } = setup({ read })
    await expect(run()).rejects.toThrow(/^translator_failed$/)
    expect(fetchSource).not.toHaveBeenCalled()
    expect(translate).not.toHaveBeenCalled()
    expect(posts()).toHaveLength(0)
    expect(calls.at(-1)).toEqual(interrupted)
  })

  it.each(['id', 'url', 'unavailable'])(
    'rejects source failure %s before inference',
    async (why) => {
      const { run, calls, fetchSource, translate, posts } = setup()
      if (why === 'id') fetchSource.mockResolvedValue({ ...snapshot, sourceId: 99 })
      if (why === 'url') fetchSource.mockResolvedValue({ ...snapshot, url: source.url + '/moved' })
      if (why === 'unavailable') fetchSource.mockRejectedValue(new Error(secret))
      await expect(run()).rejects.toThrow(/^translator_failed$/)
      expect(fetchSource).toHaveBeenCalledTimes(1)
      expect(translate).not.toHaveBeenCalled()
      expect(posts()).toHaveLength(0)
      expect(calls.at(-1)).toEqual(interrupted)
    },
  )

  it('redacts a model error even if the audit update also fails', async () => {
    const { run, calls, translate, posts } = setup({ failLog: true })
    translate.mockRejectedValue(new Error(secret + quote))
    await expect(run()).rejects.toThrow(/^translator_failed$/)
    expect(translate).toHaveBeenCalledTimes(1)
    expect(posts()).toHaveLength(0)
    expect(calls.at(-1)).toEqual(interrupted)
  })

  it.each([
    () => {
      throw new Error('timeout after sending ' + secret)
    },
    () => Response.json({ proposalId: 0 }),
    () => Response.json({ error: secret }, { status: 503 }),
  ])('never retries an ambiguous queue POST %#', async (enqueue) => {
    const { run, calls, posts } = setup({ enqueue })
    await expect(run()).rejects.toThrow(/^translator_failed$/)
    expect(posts()).toHaveLength(1)
    expect(calls.at(-1)).toEqual(interrupted)
  })
})

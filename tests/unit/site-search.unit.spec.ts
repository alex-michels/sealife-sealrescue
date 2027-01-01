import { describe, it, expect, vi } from 'vitest'
import type { Payload } from 'payload'
import { projectRow, publicText, indexBatches, currentResults } from '@/search/catalog'
import {
  indexName,
  indexRequest,
  searchEnabled,
  searchHints,
  type IndexRequest,
} from '@/search/client'
import { searchPost } from '@/search/public'
import { rebuild } from '@/search/rebuild'

const english = { site: 'sealife', locale: 'en' } as const
const russian = { site: 'sealife', locale: 'ru' } as const
const rescue = { site: 'sealrescue', locale: 'ru' } as const
const source = {
  id: 117,
  slug: 'gray-seal',
  _status: 'published',
  title: 'Grey seal',
  excerpt: 'A public summary',
}
const key = 'fixture_search_token_without_access'
const env = { SEARCH_QUERY_KEY: key, SEARCH_PORT: '17700' }
const writer = { SEARCH_INDEX_KEY: 'fixture_writer_token_without_access', SEARCH_PORT: '17700' }
const origin = 'https://sealife.info'
const fake = (docs: unknown[] = []) =>
  ({
    find: vi.fn(async () => ({ docs, page: 1, totalDocs: docs.length, hasNextPage: false })),
  }) as unknown as Payload
const init = { site: 'sealife', locale: 'en', page: 1, q: 'Grey seal' }
function call(body: unknown = init, headers: Record<string, string> = {}) {
  return new Request(origin + '/api/site-search', {
    method: 'POST',
    headers: { host: 'sealife.info', origin, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}
const hint = projectRow(english, 'content', source)!.document.id

describe('M4-T06 · search documents', () => {
  it('excludes missing translations, unsafe paths and the wrong site', () => {
    for (const patch of [
      { title: '' },
      { title: ' ' },
      { _status: 'draft' },
      { slug: '../x' },
      { slug: 'terms' },
      { slug: 'support' },
      { slug: 'games' },
      { id: 0 },
    ]) {
      expect(projectRow(english, 'content', { ...source, ...patch })).toBeNull()
    }
    expect(projectRow(rescue, 'content', source)).toBeNull()
    expect(projectRow(english, 'rescue-centers', source)).toBeNull()
    expect(
      projectRow(english, 'species', { ...source, name: 'Harbor seal', latin: 'Phoca' })?.item.href,
    ).toBe('/en/species/gray-seal')
    expect(projectRow(russian, 'games', source)?.item.href).toBe('/ru/games/gray-seal')
    expect(
      projectRow(russian, 'quizzes', { ...source, description: 'A quiz' })?.document.body,
    ).toContain('A quiz')
    const contact = {
      ...source,
      name: 'Trust',
      country: 'FI',
      description: null,
      phone: 'private',
      address: 'hidden',
    }
    const result = projectRow(rescue, 'rescue-centers', contact)
    expect(result?.item.title).toBe('Trust')
    expect(JSON.stringify(result)).not.toMatch(/hidden|private|summary/)
    expect(projectRow(rescue, 'rescue-centers', { ...contact, slug: 'A_B' })).toBeNull()
  })
  it('does not follow uploads, data in attributes, or user links', () => {
    const text = { type: 'text', text: 'a seal' }
    const tree = {
      type: 'root',
      children: [
        null,
        0,
        { type: 'link', url: 'private', children: [text] },
        { type: 'upload', children: [text] },
        { type: 'text', text: 'email@private.test' },
        { type: 'text', text: 'https://hidden.test' },
        text,
      ],
    }
    expect(publicText(tree)).toBe('a seal a seal')
    expect(publicText({ type: 'text', text: 'a'.repeat(20000) })).toHaveLength(16000)
  })
  it('omits changed or withdrawn results, respects ranking and deduplicates', async () => {
    const other = { ...source, id: 301, slug: 'new', title: 'Pups' }
    const high = projectRow(english, 'content', other)!.document.id
    expect(
      (await currentResults(fake([source, other]), english, [high, hint, hint])).map(
        (i) => i.title,
      ),
    ).toEqual(['Pups', 'Grey seal'])
    expect(await currentResults(fake([{ ...source, title: 'renamed' }]), english, [hint])).toEqual(
      [],
    )
    expect(await currentResults(fake([source]), rescue, [hint])).toEqual([])
    expect(await currentResults(fake([source]), russian, [hint])).toEqual([])
    expect(await currentResults(fake(), english, [hint])).toEqual([])
  })
})

describe('M4-T06 · server search', () => {
  it('uses only scoped keys on loopback and requests identifiers by POST', async () => {
    for (const patch of [
      { SEARCH_PORT: '1' },
      { SEARCH_PORT: '65536' },
      { SEARCH_PORT: '7700/other' },
      { SEARCH_PORT: '' },
      { SEARCH_QUERY_KEY: '' },
      { SEARCH_INDEX_KEY: key },
    ]) {
      expect(searchEnabled({ ...env, ...patch })).toBe(false)
    }
    expect(() => indexRequest(env)).toThrow('disabled')
    const send = vi.fn<typeof fetch>(async () =>
      Response.json({ hits: Array(11).fill({ id: hint, title: 'not trusted' }) }),
    )
    expect(await searchHints(english, 'grey seal', 2, env, send)).toEqual({
      ids: Array(10).fill(hint),
      more: true,
    })
    const [url, opts] = send.mock.calls[0]
    expect(url).toBe('http://127.0.0.1:17700/indexes/sl_public_v1_sealife_en/search')
    expect(opts).toMatchObject({
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + key },
    })
    expect(JSON.parse(String(opts?.body))).toEqual({
      q: 'grey seal',
      attributesToRetrieve: ['id'],
      limit: 11,
      offset: 10,
      matchingStrategy: 'all',
    })
    expect((await searchHints(english, 'test', 10, env, send)).more).toBe(false)
    const missing = indexRequest(writer, async () =>
      Response.json({ code: 'index_not_found' }, { status: 404 }),
    )
    expect(await missing('/indexes/' + indexName(english), 'GET')).toBeNull()
  })
  it('rejects invalid input, personal details, big bodies and cross-site requests before connecting', async () => {
    const send = vi.fn<typeof fetch>()
    const get = vi.fn(async () => fake())
    const submit = (request: Request) => searchPost(request, get, env, send, () => 0)
    expect((await searchPost(call(), get, {}, send)).status).toBe(404)
    const limited = await searchPost(call(), get, env, send, () => 32)
    expect(limited.status).toBe(429)
    expect(limited.headers.get('Retry-After')).toBe('32')
    expect((await submit(call(init, { 'content-type': 'text/plain' }))).status).toBe(415)
    expect((await submit(call({ ...init, q: 'x'.repeat(1024) }))).status).toBe(413)
    expect((await submit(call(init, { origin: 'https://evil.test' }))).status).toBe(403)
    expect((await submit(call({ ...init, site: 'sealrescue' }))).status).toBe(403)
    for (const patch of [
      { q: 'A' },
      { locale: 'de' },
      { site: 'admin' },
      { q: 'mail@example.test' },
      { q: '0123 4567' },
      { q: ' --' },
      { filters: ['content'] },
      { page: 11 },
      { page: 0 },
    ]) {
      expect((await submit(call({ ...init, ...patch }))).status).toBe(400)
    }
    expect(send).not.toHaveBeenCalled()
    expect(get).not.toHaveBeenCalled()
  })
  it('uses the live Payload title, fails with a generic empty body and sends no history', async () => {
    const run = (send: typeof fetch) =>
      searchPost(
        call(),
        async () => fake([source]),
        env,
        send,
        () => 0,
      )
    const response = await run(async () =>
      Response.json({ hits: [{ id: hint, title: 'stale', url: 'https://other' }] }),
    )
    expect(await response.json()).toEqual({
      results: [{ href: '/en/gray-seal', kind: 'content', title: 'Grey seal' }],
      more: false,
    })
    expect(response.headers.get('Cache-Control')).toContain('no-store')
    const empty = await run(async () => Response.json({ hits: [] }))
    expect(await empty.json()).toEqual({ results: [], more: false })
    for (const fail of [
      async () => Response.json({ hits: [{ id: '../' }] }),
      async () => Response.json({ error: 'secret' }, { status: 500 }),
      async () => {
        throw Error('private')
      },
      async () => new Response('x'.repeat(65000)),
    ]) {
      const failed = await run(fail)
      expect(failed.status).toBe(503)
      expect(await failed.json()).toEqual({})
    }
  })
})

describe('M4-T06 · replacement indexes', () => {
  it('swaps all four public scopes together and only cleans up scratch names', async () => {
    const ops: { path: string; method: string; body: unknown }[] = []
    const request: IndexRequest = async (path, method, body) => {
      ops.push({ path, method, body })
      if (path.startsWith('/tasks/')) return { uid: 123, status: 'succeeded' }
      if (method === 'GET' && path.includes('/documents/generation_'))
        return { id: path.split('/').at(-1) }
      if (method === 'GET')
        return path.endsWith('_ru') ? null : { uid: path.split('/')[2], primaryKey: 'id' }
      return { taskUid: 123 }
    }
    const result = await rebuild(fake(), request)
    expect(Object.keys(result)).toHaveLength(4)
    const swaps = ops.filter((op) => op.path === '/swap-indexes')
    expect(swaps).toHaveLength(1)
    expect(swaps[0].body).toHaveLength(4)
    const checks = ops.filter(
      (op) => op.method === 'GET' && op.path.includes('/documents/generation_'),
    )
    expect(checks).toHaveLength(4)
    expect(checks.every((c) => !c.path.includes('_stage_'))).toBe(true)
    const cleanups = ops.filter((op) => op.method === 'DELETE')
    expect(cleanups).toHaveLength(4)
    for (const op of cleanups) expect(op.path).toMatch(/_stage_[a-f0-9]{32}$/)
  })
  it('aborts on a failed task, without swapping a partial index', async () => {
    const ops: string[] = []
    let task = 0
    const request: IndexRequest = async (path, method) => {
      ops.push(method + ' ' + path)
      if (path.startsWith('/tasks/'))
        return { uid: task, status: task === 3 ? 'failed' : 'succeeded' }
      return method === 'GET' ? null : { taskUid: ++task }
    }
    await expect(rebuild(fake(), request)).rejects.toThrow('rejected')
    expect(ops).not.toContain('POST /swap-indexes')
    expect(ops.at(-2)).toMatch(/^DELETE .*_stage_/)
  })
  it('checks page completeness before swapping', async () => {
    async function read(payload: Payload) {
      for await (const batch of indexBatches(payload, english)) expect(batch).toBeDefined()
    }
    await expect(read(fake([source, source]))).rejects.toThrow('Unstable')
    const partial = {
      find: async () => ({ docs: [], page: 1, totalDocs: 2, hasNextPage: false }),
    } as unknown as Payload
    await expect(read(partial)).rejects.toThrow('Partial')
  })
})

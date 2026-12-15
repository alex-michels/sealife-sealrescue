import type { PayloadRequest } from 'payload'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { incrementReaction } from '@/endpoints/reactions'

const execute = vi.fn()
const valid = { contentId: 7, emoji: '🦭', locale: 'ru' }
const production = { host: 'sealife.info', origin: 'https://sealife.info' }
const local = { host: 'localhost:3000', origin: 'http://localhost:3000' }

async function post(body: unknown = valid, headers: Record<string, string> = {}) {
  // The externally visible host can differ from the standalone Next listener.
  const request = new Request('http://worker.internal:3000/api/reactions/increment', {
    method: 'POST',
    headers: {
      ...production,
      'content-type': 'application/json; charset=utf-8',
      'x-forwarded-for': '192.0.2.10',
      ...headers,
    },
    body: typeof body === 'string' || body === null ? body : JSON.stringify(body),
  })
  const response = await incrementReaction.handler(
    Object.assign(request, {
      payload: { db: { drizzle: { execute } } },
    }) as unknown as PayloadRequest,
  )
  expect(response.headers.get('cache-control')).toBe('no-store')
  return response
}

let testWindow = 0
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(++testWindow * 120_000)
  execute.mockReset().mockResolvedValue({ rows: [{ count: '8' }] })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('M1-T12 — public reaction increment', () => {
  it.each([
    ['ru', '🦭', production],
    ['en', '❤️', { host: 'www.sealife.info', origin: 'https://www.sealife.info' }],
    ['ru', '😂', local],
    ['en', '😭', { host: '127.0.0.1:3100', origin: 'http://127.0.0.1:3100' }],
  ] as const)(
    'accepts a same-origin %s %s and returns only the new count',
    async (locale, emoji, headers) => {
      const response = await post(
        { ...valid, emoji, locale },
        { ...headers, 'sec-fetch-site': 'same-origin' },
      )
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ count: 8 })
      expect(execute).toHaveBeenCalledOnce()
    },
  )

  it.each<Record<string, string>>([
    { origin: '' },
    { origin: 'null' },
    { origin: 'https://www.sealife.info' },
    { origin: 'http://sealife.info' },
    { origin: 'https://sealife.info:444' },
    { host: 'sealrescue.info', origin: 'https://sealrescue.info' },
    { host: 'attacker.example', origin: 'https://attacker.example' },
    { origin: 'https://attacker.example', 'x-forwarded-host': 'attacker.example' },
    { 'sec-fetch-site': 'same-site' },
    { 'sec-fetch-site': 'cross-site' },
    { ...local, origin: 'http://localhost:3100' },
    { ...local, origin: 'https://localhost:3000' },
  ])('rejects a missing, foreign or mismatched origin %#', async (headers) => {
    expect((await post(valid, headers)).status).toBe(400)
    expect(execute).not.toHaveBeenCalled()
  })

  it.each([
    { contentId: '7' },
    { contentId: 0 },
    { contentId: -1 },
    { contentId: 1.5 },
    { contentId: 2147483648 },
    { emoji: '❤' },
    { emoji: '👍' },
    { locale: 'de' },
    { locale: 'all' },
    { count: 500 },
    { key: 'content:8' },
    { email: 'not-collected@example.org' },
  ])('rejects unsupported values and extra fields %#', async (fields) => {
    expect((await post({ ...valid, ...fields })).status).toBe(400)
    expect(execute).not.toHaveBeenCalled()
  })

  it('limits JSON by bytes with or without a reliable Content-Length', async () => {
    expect((await post(valid, { 'content-type': 'text/plain' })).status).toBe(415)
    expect((await post(valid, { 'content-length': '1025' })).status).toBe(413)
    expect((await post('я'.repeat(513), { 'content-length': '1' })).status).toBe(413)
    expect((await post('{')).status).toBe(400)
    expect((await post(null)).status).toBe(400)
    expect(execute).not.toHaveBeenCalled()
  })

  it('distinguishes hidden content from invalid counters and never retries a failed write', async () => {
    execute.mockResolvedValueOnce({ rows: [] })
    execute.mockResolvedValueOnce({ rows: [{ count: null }] })
    execute.mockRejectedValueOnce(new Error('private database details'))
    expect((await post()).status).toBe(404)
    expect((await post()).status).toBe(503)
    const failed = await post()
    expect(failed.status).toBe(503)
    expect(await failed.json()).toEqual({})
    expect(execute).toHaveBeenCalledTimes(3)
  })

  it('uses the last proxy hop, groups IPv6 by /64 and expires the bucket after one minute', async () => {
    const address = (index: number) => ({
      'x-forwarded-for': `192.0.2.${index}, 2001:db8:0:1::${index}`,
    })
    for (let i = 1; i <= 20; i++) expect((await post(valid, address(i))).status).toBe(200)
    vi.setSystemTime(Date.now() + 15_001)
    const limited = await post(valid, address(21))
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBe('45')
    expect(execute).toHaveBeenCalledTimes(20)
    expect((await post(valid, { 'x-forwarded-for': '2001:db8:0:2::1' })).status).toBe(200)
    vi.setSystemTime(Date.now() + 44_999)
    expect((await post(valid, address(21))).status).toBe(200)
  })

  it('limits rotating clients to 600 requests even if they submit invalid bodies', async () => {
    for (let i = 0; i < 600; i++) {
      const headers = { 'x-forwarded-for': `192.0.2.${1 + (i % 40)}` }
      expect((await post(null, headers)).status).toBe(400)
    }
    const limited = await post()
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBe('60')
    expect(execute).not.toHaveBeenCalled()
  })
})

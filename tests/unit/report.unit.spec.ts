import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PayloadRequest } from 'payload'
import { canCreateSubmission, submitReport } from '@/endpoints/report'
import { reportChallenge } from '@/report/turnstile'
import { reportCopy } from '@/i18n/report'

const create = vi.fn()
const fetchMock = vi.fn()
const valid = { submissionType: 'correction', message: '  Wrong number\nPlease check.  ' }
const verified = { success: true, hostname: 'sealrescue.info', action: 'rescue_report' }
let counter = 0

function submit(body: unknown = valid, headers?: Record<string, string>) {
  const request = new Request('https://sealrescue.info/api/user-submissions/submit', {
    method: 'POST',
    headers: {
      ...(typeof body === 'object' && body !== null && 'review' in body
        ? { origin: 'https://sealife.info', host: 'sealife.info' }
        : {}),
      'content-type': 'application/json; charset=utf-8',
      'x-forwarded-for': `192.0.2.${++counter}`,
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
  return submitReport.handler(
    Object.assign(request, { payload: { create } }) as unknown as PayloadRequest,
  )
}

beforeEach(() => {
  vi.stubEnv('TURNSTILE_SITE_KEY', '')
  vi.stubEnv('TURNSTILE_SECRET_KEY', '')
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
  vi.resetAllMocks()
})

describe('M2-T04 — moderation queue', () => {
  it('only accepts allowlisted fields and keeps status and access under server control', async () => {
    expect(reportCopy.en.submit).toBeTruthy()
    expect(reportCopy.ru.submit).toBeTruthy()
    const response = await submit({ ...valid, nick: ' @handle_1 ' })
    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({ accepted: true })
    expect(fetchMock).not.toHaveBeenCalled()
    const [args] = create.mock.calls[0]!
    expect(args).toMatchObject({
      collection: 'user-submissions',
      overrideAccess: false,
      data: {
        summary: 'Wrong number',
        content: valid.message.trim(),
        submissionType: 'correction',
        status: 'pending',
        contactHandle: '@handle_1',
      },
    })
    const access = (context: object) => canCreateSubmission({ req: { context } as PayloadRequest })
    expect(access(args.context)).toBe(true)
    expect(access({ verifiedReport: true })).toBe(false)
    expect(access(JSON.parse(JSON.stringify(args.context)))).toBe(false)
  })

  it.each([
    { message: '    ' },
    { message: 'a'.repeat(2001) },
    { message: 'email@example.org' },
    { message: 'email＠example.org' },
    { message: 'mailto:hi%40example.org' },
    { nick: 'email@example.org' },
    { nick: 'x'.repeat(65) },
    { email: 'email@example.org' },
    { submissionType: 'other' },
    { message: ['a'] },
    { relatedId: 'abc' },
    { status: 'approved' },
    { center: 'bad/path' },
    { token: 't'.repeat(2049) },
  ])('rejects invalid input %# before verification and writes', async (input) => {
    expect((await submit({ ...valid, ...input })).status).toBe(400)
    expect(create).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects bad media type, malformed JSON and large streamed or declared bodies', async () => {
    expect((await submit(valid, { 'content-type': 'text/plain' })).status).toBe(415)
    expect((await submit('{')).status).toBe(400)
    expect((await submit(valid, { 'content-length': '99999' })).status).toBe(413)
    expect((await submit('я'.repeat(9000))).status).toBe(413)
    expect(create).not.toHaveBeenCalled()
  })

  it('does not echo sensitive details or acknowledge a failed database write', async () => {
    create.mockRejectedValueOnce(new Error('private'))
    const response = await submit()
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ accepted: false })
  })
})

describe('M2-T14 — server-side Turnstile verification', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('TURNSTILE_SITE_KEY', 'public-site-key')
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'secret')
  })

  it.each([
    ['', ''],
    ['public-site-key', ''],
    ['', 'secret'],
    ['1x00000000000000000000AA', 'secret'],
    ['public-site-key', '1x0000000000000000000000000000000AA'],
  ])('fails closed on missing, incomplete or dummy credentials %#', async (site, secret) => {
    vi.stubEnv('TURNSTILE_SITE_KEY', site)
    vi.stubEnv('TURNSTILE_SECRET_KEY', secret)
    expect(reportChallenge()).toEqual({ mode: 'unavailable' })
    expect((await submit()).status).toBe(503)
    expect(create).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sends only secret and response, never a message, contact or IP', async () => {
    expect(reportChallenge()).toEqual({ mode: 'turnstile', siteKey: 'public-site-key' })
    fetchMock.mockResolvedValueOnce(Response.json(verified))
    expect((await submit({ ...valid, token: 'proof' })).status).toBe(201)
    const [url, options] = fetchMock.mock.calls[0]!
    expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify')
    expect(options.method).toBe('POST')
    expect(String(options.body)).toBe('secret=secret&response=proof')
    expect(create.mock.calls[0]![0].data).not.toHaveProperty('token')
  })

  it('rejects missing tokens, mismatched actions, untrusted hostnames and siteverify failures', async () => {
    expect((await submit()).status).toBe(403)
    expect(fetchMock).not.toHaveBeenCalled()
    for (const change of [
      { success: false },
      { action: 'other' },
      { hostname: 'sealrescue.info.test' },
    ]) {
      fetchMock.mockResolvedValueOnce(Response.json({ ...verified, ...change }))
      expect((await submit({ ...valid, token: 'proof' })).status).toBe(403)
    }
    fetchMock.mockRejectedValueOnce(new Error('timeout'))
    expect((await submit({ ...valid, token: 'proof' })).status).toBe(503)
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }))
    expect((await submit({ ...valid, token: 'proof' })).status).toBe(503)
    expect(create).not.toHaveBeenCalled()
  })
})

describe('EU-10 · public editorial review', () => {
  const review = { location: 'https://sealife.info/en/article', kind: 'appeal', confirmed: true }
  const request = {
    site: 'sealife',
    submissionType: 'report',
    message: 'Please review this decision',
    review,
  }

  it('records only the moderated public location, purpose and explanation', async () => {
    expect((await submit(request)).status).toBe(201)
    expect(create.mock.calls[0]![0].data).toEqual({
      submissionType: 'report',
      status: 'pending',
      summary: request.message,
      content: request.message,
      contactHandle: null,
      relatedCollection: 'site-appeal',
      relatedId: review.location,
    })
  })
  it.each([
    { review: undefined },
    { submissionType: 'correction' },
    { center: 'a' },
    { nick: 'test' },
    { site: 'unknown' },
    { review: { ...review, location: 'https://example.com/' } },
    { review: { ...review, location: 'https://sealife.info/en?key=sensitive' } },
    { review: { ...review, confirmed: false } },
    { review: { ...review, kind: 'publish' } },
    { review: { ...review, extra: 'data' } },
  ])('rejects invalid parameters %# before writing', async (change) => {
    expect((await submit({ ...request, ...change })).status).toBe(400)
    expect(create).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('rejects a review initiated by another origin', async () => {
    expect((await submit(request, { origin: 'https://different.example' })).status).toBe(403)
    expect(create).not.toHaveBeenCalled()
  })

  it('binds the verification response to the selected host', async () => {
    vi.stubEnv('TURNSTILE_SITE_KEY', 'site-key')
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'secret')
    fetchMock.mockResolvedValueOnce(Response.json(verified))
    expect((await submit({ ...request, token: 'proof' })).status).toBe(403)
    fetchMock.mockResolvedValueOnce(Response.json({ ...verified, hostname: 'www.sealife.info' }))
    expect((await submit({ ...request, token: 'proof' })).status).toBe(201)
    expect(create).toHaveBeenCalledTimes(1)
  })
})

describe('SEC-05 — transient abuse limits', () => {
  it('shares an IPv6 /64 bucket, ignores spoofable headers and reopens after one minute', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 120_000)
    for (let i = 0; i < 6; i++) {
      const response = await submit(valid, {
        'x-forwarded-for': `192.0.2.${i}, 2001:db8::${i}`,
        'x-real-ip': `203.0.113.${i}`,
      })
      expect(response.status).toBe(i < 5 ? 201 : 429)
      if (i === 5) expect(response.headers.get('Retry-After')).toBe('60')
    }
    expect(create).toHaveBeenCalledTimes(5)
    vi.setSystemTime(Date.now() + 60_000)
    expect((await submit(valid, { 'x-forwarded-for': '2001:db8::1' })).status).toBe(201)
  })

  it('bounds total work for a stream of distinct addresses even with invalid bodies', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 300_000)
    for (let i = 0; i < 120; i++) {
      expect((await submit('{}', { 'x-forwarded-for': `203.0.113.${i}` })).status).toBe(400)
    }
    expect((await submit()).status).toBe(429)
    expect(create).not.toHaveBeenCalled()
    vi.setSystemTime(Date.now() + 60_000)
    expect((await submit()).status).toBe(201)
  })
})

import { afterEach, expect, it, vi } from 'vitest'
import type { PayloadRequest } from 'payload'
import { ConsentEvents, consentEvent, expiryDay } from '@/collections/ConsentEvents'
import { decide } from '@/app/(frontend)/_components/consent/decide'
import { getConsent, hasReactionConsent } from '@/app/(frontend)/_components/consent/consent'

const entry = {
  site: 'sealife',
  purpose: 'analytics',
  decision: 'granted',
  method: 'banner',
  language: 'en',
  revision: 2,
}
const create = vi.fn()
const query = vi.fn()
const error = vi.fn()
async function post(data: unknown, host = 'sealife.info', origin = 'https://' + host) {
  const request = new Request('http://worker.internal:3000/api/consent-events/record', {
    headers: { host, origin, 'content-type': 'application/json', 'x-forwarded-for': '192.0.2.3' },
    method: 'POST',
    body: JSON.stringify(data),
  })
  return consentEvent(
    Object.assign(request, {
      payload: { create, db: { pool: { query } }, logger: { error } },
    }) as unknown as PayloadRequest,
  )
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  vi.useRealTimers()
})

it('EU-08 · never stores request metadata and only prunes expired decisions', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2027-01-01T22:04:56Z'))
  expect(expiryDay(new Date())).toBe('2026-07-06')
  const response = await post(entry)
  expect(response.status).toBe(204)
  expect(response.headers.get('cache-control')).toBe('no-store')
  expect(response.headers.has('set-cookie')).toBe(false)
  expect(create).toHaveBeenCalledWith({
    collection: 'consent-events',
    overrideAccess: true,
    data: { ...entry, day: '2027-01-01' },
  })
  expect(query).toHaveBeenCalledWith(expect.stringContaining('day < $1'), ['2026-07-06'])
  expect(ConsentEvents.timestamps).toBe(false)
  expect((await post({ ...entry, site: 'sealrescue' }, 'www.sealrescue.info')).status).toBe(204)
})

it('EU-08 · rejects foreign hosts, oversize bodies, identifiers, old revisions and contradictory choices', async () => {
  for (const patch of [
    { email: 'private' },
    { id: 5 },
    { url: '/' },
    { purpose: 'unknown' },
    { revision: 0 },
    { revision: 1 },
    { revision: 3 },
    { purpose: 'reactions', method: 'settings', revision: 2 },
    { purpose: 'reactions' },
    { site: 'sealrescue', purpose: 'reactions', method: 'settings' },
    { method: 'reject_all' },
    { method: 'reaction' },
    { decision: 'withdrawn' },
    { language: 'de' },
  ])
    expect((await post({ ...entry, ...patch })).status).toBe(400)
  expect((await post(entry, 'sealife.info', 'https://external.invalid')).status).toBe(403)
  expect((await post(entry, 'sealrescue.info')).status).toBe(403)
  expect((await post('x'.repeat(300))).status).toBe(413)
  expect(create).not.toHaveBeenCalled()
})

it('M0-T13 · analytics grants require v2 while v1 refusals and reaction choices still apply', () => {
  for (const [cookie, value] of [
    ['granted.v1', null],
    ['granted.v2', 'granted'],
    ['denied.v1', 'denied'],
    ['denied.v2', 'denied'],
    ['denied.v1.extra', null],
    ['granted.v2.extra', null],
    ['granted.v3', null],
    ['%ZZ', null],
  ] as const) {
    vi.stubGlobal('document', {
      cookie: 'sl-consent=' + cookie + '; sl-reaction-consent=granted.v1',
    })
    expect(getConsent()).toBe(value)
    expect(hasReactionConsent()).toBe(true)
  }
})

it('M0-T13 · reactions retain their separate revision on the client and server', async () => {
  const reaction = { ...entry, method: 'reaction', purpose: 'reactions', revision: 1 }
  expect((await post(reaction)).status).toBe(204)
  const send = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', send)
  vi.stubGlobal('document', {
    documentElement: { dataset: { site: 'sealife' }, lang: 'en' },
    cookie: '',
  })
  await decide('reactions', 'granted', 'reaction', () => {
    document.cookie = 'sl-reaction-consent=granted.v1'
  })
  expect(JSON.parse(send.mock.calls[0][1].body)).toEqual(reaction)
})

it('EU-08 · handles database failures, withdrawal and per-minute limits', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2027-01-03T22:04:56Z'))
  create.mockRejectedValueOnce(new Error('private'))
  expect((await post(entry)).status).toBe(503)
  query.mockRejectedValueOnce(new Error('private'))
  expect((await post({ ...entry, decision: 'withdrawn', method: 'settings' })).status).toBe(204)
  expect(error).toHaveBeenCalledWith('EU-08 consent log retention check failed')
  for (let n = 0; n < 38; n++) expect((await post(entry)).status).toBe(204)
  expect((await post(entry)).status).toBe(429)
})

it('EU-08 · consent cannot win a race against a subsequent rejection', async () => {
  let release!: (response: Response) => void
  const delayed = new Promise<Response>((resolve) => {
    release = resolve
  })
  const fetch = vi.fn().mockReturnValueOnce(delayed).mockRejectedValueOnce(new Error('offline'))
  vi.stubGlobal('fetch', fetch)
  vi.stubGlobal('document', {
    documentElement: { dataset: { site: 'sealife' }, lang: 'en' },
    cookie: '',
  })
  const apply = vi.fn()
  const reject = vi.fn()
  const grant = decide('analytics', 'granted', 'banner', apply)
  expect(apply).not.toHaveBeenCalled()
  expect(await decide('analytics', 'denied', 'banner', reject)).toBe(true)
  expect(reject).toHaveBeenCalledOnce()
  release(new Response(null, { status: 204 }))
  await grant
  expect(apply).not.toHaveBeenCalled()
  expect(fetch.mock.calls[0][1]).toMatchObject({
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
  })
  fetch.mockResolvedValueOnce(new Response(null, { status: 503 }))
  expect(await decide('analytics', 'granted', 'settings', apply)).toBe(false)
  expect(apply).not.toHaveBeenCalled()
})

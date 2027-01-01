import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { inspectDomains } from '../../scripts/check-domains.mjs'

const settings = { DOMAIN_IPV4: '192.0.2.1', DOMAIN_IPV6: '2001:0db8::1' }
const preview = {
  v4: async () => ['192.0.2.1'],
  v6: async () => ['2001:db8::1'],
  certificate: async () => 40 * 86400000,
  now: 0,
  head: async (target) => {
    if (target.startsWith('http:')) return Response.redirect(target.replace('http:', 'https:'), 308)
    if (target.includes('www.')) return Response.redirect(target.replace('www.', ''), 308)
    return new Response(null, {
      status: 200,
      headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
    })
  },
}
test('M0-T03 · both origins and both www aliases require DNS, TLS and fixed destinations', async () => {
  const report = await inspectDomains(settings, preview)
  assert.deepEqual(
    report.map((row) => row.host),
    ['sealife.info', 'www.sealife.info', 'sealrescue.info', 'www.sealrescue.info'],
  )
  assert.ok(report.every((row) => row.days === 40))
  const missing = async () => {
    throw Object.assign(Error(), { code: 'ENODATA' })
  }
  assert.equal(
    (await inspectDomains({ DOMAIN_IPV4: settings.DOMAIN_IPV4 }, { ...preview, v6: missing }))
      .length,
    4,
  )
})
test('M0-T03 · unexpected AAAA, expiry, untrusted redirects and cacheable HTML fail the check', async () => {
  for (const patch of [
    { v4: async () => [] },
    { v6: async () => ['2001:db8::1', '2001:db8::2'] },
    { certificate: async () => 13 * 86400000 },
    { certificate: async () => NaN },
    { head: async () => Response.redirect('https://wrong.test/', 308) },
    {
      head: async (url) =>
        url.includes('www.') ? Response.redirect('https://wrong.test/', 308) : preview.head(url),
    },
    {
      head: async (url) =>
        url.startsWith('https:') ? new Response(null, { status: 200 }) : preview.head(url),
    },
  ])
    await assert.rejects(inspectDomains(settings, { ...preview, ...patch }))
  for (const input of [{}, { DOMAIN_IPV4: 'name.test' }, { DOMAIN_IPV6: '127.0.0.1' }])
    await assert.rejects(inspectDomains(input, preview))
})

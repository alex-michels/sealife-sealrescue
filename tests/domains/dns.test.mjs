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

test('M0-T03 · exercise both families for every host and report the earlier expiry', async () => {
  const calls = []
  const report = await inspectDomains(settings, {
    ...preview,
    certificate: async (host, ip) => {
      calls.push([host, ip])
      return (ip === '2001:db8::1' ? 14 : 40) * 86400000
    },
    head: async (url, ip) => {
      calls.push([url, ip])
      return preview.head(url)
    },
  })
  assert.equal(report.length, 4)
  assert.deepEqual(
    calls,
    report.flatMap(({ host }) =>
      ['192.0.2.1', '2001:db8::1'].flatMap((ip) => [
        [host, ip],
        ['http://' + host + '/en/terms', ip],
        ['https://' + host + '/en/terms', ip],
      ]),
    ),
  )
  assert.ok(report.every(({ days }) => days === 14))
  const onlyV6 = await inspectDomains(
    { DOMAIN_IPV6: settings.DOMAIN_IPV6 },
    {
      ...preview,
      v4: async () => [],
      head: async (url, ip) => {
        assert.equal(ip, '2001:db8::1')
        return preview.head(url)
      },
    },
  )
  assert.equal(onlyV6.length, 4)
})

test('M0-T03 · a working IPv4 path cannot hide a bad IPv6 certificate, redirect or cache policy', async () => {
  await assert.rejects(
    inspectDomains(settings, {
      ...preview,
      certificate: async (host, ip) =>
        ip === '2001:db8::1' ? 13 * 86400000 : preview.certificate(),
    }),
    /IPv6 certificate/,
  )
  for (const [target, bad, error] of [
    [
      'http://sealife.info/en/terms',
      Response.redirect('https://other.test/', 308),
      /IPv6 HTTP redirect/,
    ],
    [
      'https://www.sealrescue.info/en/terms',
      Response.redirect('https://sealife.info/en/terms', 308),
      /IPv6 canonical redirect/,
    ],
    ...['private, x-no-store', 'public, no-store', 'private, no-store, public'].map((value) => [
      'https://sealrescue.info/en/terms',
      new Response(null, {
        headers: { 'cache-control': value, 'x-content-type-options': 'nosniff' },
      }),
      /IPv6 dynamic page policy/,
    ]),
  ]) {
    await assert.rejects(
      inspectDomains(settings, {
        ...preview,
        head: async (url, ip) => (ip === '2001:db8::1' && url === target ? bad : preview.head(url)),
      }),
      error,
    )
  }
})

test('M0-T03 · verify the whole DNS answer before opening any socket for a name', async () => {
  let opened = false
  await assert.rejects(
    inspectDomains(settings, {
      ...preview,
      v6: async () => ['2001:db8::1', '2001:db8::2'],
      certificate: async () => {
        opened = true
        return preview.certificate()
      },
      head: async (url) => {
        opened = true
        return preview.head(url)
      },
    }),
    /DNS mismatch/,
  )
  assert.equal(opened, false)
})

import { test, expect } from '@playwright/test'
import { scanCompliance } from '../../src/agents/complianceAudit'
import { authorities, auditPages } from '../../src/agents/complianceReport'
import { digestAuthority, inspectPublicPage } from '../../src/agents/complianceInspect'
import { counts } from '../fixtures/compliance'

test.use({ javaScriptEnabled: false, serviceWorkers: 'block', acceptDownloads: false })
test('M3-T04 · check both SSR sites and count every official source without executing it', async ({
  page,
  request,
}) => {
  test.setTimeout(300_000)
  const requests: string[] = []
  await page.route('**/*', (route) => {
    requests.push(route.request().resourceType())
    return route.abort()
  })
  const result = await scanCompliance(
    page,
    async (url) => {
      const rule = authorities.find((a) => a.url === url.href)
      if (rule) {
        const href =
          rule.kind === 'github'
            ? url.pathname + '/GHSA-abcd-efgh-ijkl'
            : '/en/blog/vulnerability/test-releases'
        const html = `<body><script>window.foreign = true</script><img src="https://unused.invalid/"><div id="${rule.anchor}">${rule.markers.join(' ')} ${'Legal text '.repeat(30)}</div><a href="${href}">Bulletin</a></body>`
        return { html, headers: {} }
      }
      const route = auditPages.find((p) => p.url === url.href)
      if (!route) throw new Error('Unlisted origin')
      const res = await request.get(
        'http://localhost:3000' + url.pathname + '?site=' + route.site,
        { maxRedirects: 0 },
      )
      if (res.status() !== 200) throw new Error('Unexpected SSR status')
      return { html: await res.text(), headers: res.headers() }
    },
    async () => counts,
  )
  expect(result.sources.filter((s) => !s.digest)).toEqual([])
  expect(result.complete).toBe(true)
  expect(result.pages).toHaveLength(30)
  expect(
    result.pages.flatMap(({ url, issues }) =>
      issues.filter((issue) => !['draft', 'contact'].includes(issue)).map((issue) => [url, issue]),
    ),
  ).toEqual([])
  expect(
    result.pages.filter((p) => p.url.endsWith('/legal-notice') && p.issues.includes('draft')),
  ).toHaveLength(6)
  expect(JSON.stringify(result)).not.toContain('example.org')
  expect(requests).toEqual([])
  expect(await page.evaluate(() => Object.hasOwn(window, 'foreign'))).toBe(false)
})
test('M3-T04 · untrusted text cannot hide missing controls or supply arbitrary URLs', async ({
  page,
}) => {
  const target = auditPages.find((t) => t.locale === 'en' && t.slug === 'cookies')!
  const html =
    '<html lang="ru"><main><input name="email"><script src="https://plausible.example/script.js"></script><button hidden>Enable analytics</button><button>Disable analytics</button></main></html>'
  const issues = await inspectPublicPage(page, target, { html, headers: {} })
  expect(issues).toEqual(
    expect.arrayContaining([
      'identity',
      'footer',
      'controls',
      'nosniff',
      'framing',
      'referrer',
      'email',
      'tracker',
    ]),
  )
  const rule = authorities[0]
  expect(
    await digestAuthority(page, rule, '<script>' + rule.markers.join(' ') + '</script>'),
  ).toBeNull()
  const report = await scanCompliance(
    page,
    async () => {
      throw new Error('anonymous private detail')
    },
    async () => null,
  )
  expect(report.complete).toBe(false)
  expect(report.pages.every((p) => p.issues[0] === 'unavailable')).toBe(true)
  expect(JSON.stringify(report)).not.toContain('private detail')
})

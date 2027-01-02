import { test, expect } from '@playwright/test'
import { inspectSites } from '../../src/agents/monitorPages'
import { siteBaseUrl, sites, siteIds } from '../../src/site/config'
import { staticPages } from '../../src/site/staticPages'

test('M4-T07 · sandboxed monitoring catches broken links without executing markup or following host overrides', async ({
  browser,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    serviceWorkers: 'block',
    offline: true,
    acceptDownloads: false,
  })
  try {
    await context.route('**/*', (route) => route.abort())
    const page = await context.newPage()
    const requests: string[] = []
    const result = await inspectSites(page, {
      pause: async () => {},
      days: async (origin) => (origin.includes('rescue') ? 3 : 65),
      download: async (url, kind) => {
        requests.push(url.href)
        const site = siteIds.find((site) => siteBaseUrl(sites[site]) === url.origin)
        if (!site) throw Error('Rejected')
        if (kind === 'source')
          return (
            'User-agent: *\nDisallow: /admin\nDisallow: /api/\nSitemap: ' +
            url.origin +
            '/sitemap.xml\n'
          )
        if (kind === 'sitemap') {
          if (site === 'sealrescue')
            return '<urlset><url><loc>https://untrusted.invalid/en</loc></url></urlset>'
          const entries = staticPages(site).flatMap(({ path, locales }) =>
            locales.map((lang) => '<url><loc>' + url.origin + '/' + lang + path + '</loc></url>'),
          )
          return '<urlset>' + entries.join('') + '</urlset>'
        }
        if (url.pathname === '/ru/missing') throw Error('404')
        const links =
          site === 'sealife' && url.pathname === '/en'
            ? '<a href="/ru/missing?ignored=1">broken</a><a href="/ru/missing">duplicate</a><a href="//private.invalid/ru">ignored</a><a href="/admin">private</a><img src="https://untrusted.invalid/"><script>document.title="changed"</script>'
            : ''
        return (
          '<html lang="' +
          url.pathname.split('/')[1] +
          '" data-site="' +
          site +
          '"><body><h1>Page</h1>' +
          links +
          '</body></html>'
        )
      },
    })
    expect(result[0]).toMatchObject({
      sitemap: true,
      robots: true,
      days: 65,
      broken: 1,
      examples: ['/ru/missing'],
      incomplete: false,
    })
    expect(result[1]).toMatchObject({ sitemap: false, robots: true, days: 3, broken: 0 })
    expect(requests.filter((url) => url.includes('missing'))).toEqual([
      'https://sealife.info/ru/missing',
    ])
    expect(requests.join(' ')).not.toMatch(/invalid|ignored|admin/)
    expect(await page.title()).toBe('')
  } finally {
    await context.close()
  }
})
test('M4-T07 · the scan stops retrying an unavailable origin and reports incomplete coverage', async ({
  page,
}) => {
  const failure = async () => {
    throw Error('offline')
  }
  const result = await inspectSites(page, {
    pause: async () => {},
    days: failure,
    download: failure,
  })
  for (const row of result)
    expect(row).toMatchObject({
      robots: false,
      sitemap: false,
      checked: 4,
      homeFailures: 2,
      days: null,
      incomplete: true,
    })
})

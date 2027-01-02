import { expect, test } from '@playwright/test'
import { isRouteLocale, locales, routeLocales } from '@/i18n/config'
import { siteBaseUrl, siteIds, sites, type SiteId } from '@/site/config'
import { legalSlugs } from '@/site/legalRoutes'

const local = 'http://localhost:3000'
const filters = new Set([
  'page',
  'topic',
  'center',
  'country',
  'region',
  'phone',
  'emergency',
  'status',
])

// Host, port and protocol never come from the document. Use an explicit site on
// every request because the two virtual hosts set the same localhost cookie.
function localUrl(url: URL, site: SiteId) {
  const result = new URL(local)
  result.pathname = url.pathname
  result.search = url.search
  result.searchParams.set('site', site)
  return result.href
}

test('QA-37 / QA-02: sitemap, hreflang, navigation and footer links on both sites', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(180_000)
  // Chromium is only a parser. Do not visit documents, execute their scripts,
  // submit forms, run a game or allow subresource requests.
  await page.route('**/*', (route) => route.abort())
  const queue: { url: URL; site: SiteId; source: string }[] = []
  const seen = new Set<string>()
  const external = new Set<string>()
  const errors: string[] = []

  function enqueue(href: string, source: string) {
    const url = URL.parse(href, source)
    if (!href.trim() || !url || url.username || url.password) {
      errors.push(`${source} → invalid href`)
      return
    }
    if (!['http:', 'https:'].includes(url.protocol)) return
    const site = siteIds.find((id) => sites[id].domain === url.hostname)
    if (!site) {
      external.add(url.hostname)
      return
    }
    if (/^\/(?:api|admin|_next|_static)(?:\/|$)/i.test(url.pathname)) return
    if (url.port || (url.pathname !== '/' && !isRouteLocale(url.pathname.split('/')[1]))) {
      errors.push(`${source} → unexpected public path ${url.origin}${url.pathname}`)
      return
    }
    // Keep distinct paginated/filtered pages, discard tracking and preview tokens.
    for (const key of [...url.searchParams.keys()]) {
      if (!filters.has(key)) url.searchParams.delete(key)
    }
    url.searchParams.sort()
    url.hash = ''
    if (seen.has(url.href)) return
    seen.add(url.href)
    queue.push({ url, site, source })
  }

  for (const site of siteIds) {
    const origin = siteBaseUrl(sites[site])
    const sitemap = new URL('/sitemap.xml', origin)
    const res = await request.get(localUrl(sitemap, site), { maxRedirects: 0 })
    expect(res.status(), sitemap.href).toBe(200)
    const { locations, alternates } = await page.evaluate(
      (xml) => {
        const doc = new DOMParser().parseFromString(xml, 'application/xml')
        if (doc.documentElement.localName !== 'urlset' || doc.querySelector('parsererror')) {
          throw new Error('Invalid sitemap XML')
        }
        const links = doc.getElementsByTagNameNS('http://www.w3.org/1999/xhtml', 'link')
        return {
          locations: Array.from(
            doc.getElementsByTagNameNS('*', 'loc'),
            (el) => el.textContent?.trim() ?? '',
          ),
          alternates: Array.from(links, (el) => el.getAttribute('href') ?? ''),
        }
      },
      await res.text(),
    )
    await res.dispose()
    for (const locale of locales) {
      expect(locations, sitemap.href).toContain(`${origin}/${locale}`)
    }
    for (const locale of routeLocales) {
      for (const slug of legalSlugs) {
        expect(locations, sitemap.href).toContain(`${origin}/${locale}/${slug}`)
      }
    }
    expect(alternates.length, sitemap.href).toBeGreaterThan(0)
    for (const href of [...locations, ...alternates]) {
      if (URL.parse(href)?.origin !== origin) errors.push(`${sitemap.href} → wrong origin`)
      else enqueue(href, sitemap.href)
    }
  }

  async function check({ url, site, source }: (typeof queue)[number]) {
    const res = await request.get(localUrl(url, site), {
      maxRedirects: 0,
      headers: { 'Accept-Language': 'en' },
    })
    const trace = `${source} → ${url.href}`
    try {
      // The unprefixed cross-site home link redirects to a locale. Both home
      // pages are already in the sitemap. Never follow an arbitrary Location.
      if (url.pathname === '/') {
        const target = URL.parse(res.headers().location ?? '', local)
        if (
          ![307, 308].includes(res.status()) ||
          !target ||
          ![local, url.origin].includes(target.origin) ||
          !locales.some((locale) => target.pathname === `/${locale}`)
        ) {
          errors.push(`${trace} (unexpected home redirect)`)
        }
        return
      }
      if (res.status() !== 200 || !res.headers()['content-type']?.includes('text/html')) {
        errors.push(`${trace} (HTTP ${res.status()}, expected HTML)`)
        return
      }
      const { links, menu, footer, alternate } = await page.evaluate(
        (html) => {
          const template = document.createElement('template')
          template.innerHTML = html
          const doc = template.content
          const selector = 'a[href], link[rel~="alternate"][hreflang], link[rel~="canonical"]'
          return {
            links: Array.from(
              doc.querySelectorAll(selector),
              (el) => el.getAttribute('href') ?? '',
            ),
            menu: !!doc.querySelector('header nav:not([hidden]) a[href]'),
            footer: !!doc.querySelector('footer nav[aria-label] a[href$="/legal-notice"]'),
            alternate: !!doc.querySelector('link[rel~="alternate"][hreflang][href]'),
          }
        },
        await res.text(),
      )
      if (!menu || !footer || !alternate) errors.push(`${trace} (missing menu, footer or hreflang)`)
      for (const href of links) enqueue(href, url.href)
    } finally {
      await res.dispose()
    }
  }

  // Newly discovered URLs join the tail. Each distinct target runs once.
  for (let start = 0; start < queue.length;) {
    const batch = queue.slice(start, start + 4)
    start += batch.length
    await Promise.all(batch.map(check))
  }
  if (external.size) {
    testInfo.annotations.push({
      type: 'warning',
      description: `External hosts not contacted: ${[...external].sort().join(', ')}`,
    })
  }
  expect(errors, `${seen.size} internal URLs checked`).toEqual([])
})

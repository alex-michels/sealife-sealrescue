import { connect } from 'node:tls'
import { setTimeout as delay } from 'node:timers/promises'
import type { Page } from 'playwright'
import { locales } from '../i18n/config'
import { siteBaseUrl, sites, siteIds, type SiteId } from '../site/config'
import { legalSlugs } from '../site/legalRoutes'
import { staticPages } from '../site/staticPages'
import { sitemapLocations } from './seoAudit'
import { resolvePublicSource } from './sourcePolicy'
import { downloadSource, launchSourceBrowser } from './sourceFetcher'

const origins = siteIds.map((site) => siteBaseUrl(sites[site]))
const legal = new Set(legalSlugs.map((slug) => '/de/' + slug))
const limit = 256
const entry = /^\/(?:en|ru)(?:\/[a-zA-Z0-9_-]{1,200}){0,2}$/

// XML and HTML are untrusted. Neither query strings nor fragments ever become requests.
export function pageAddress(base: string, href: string): string | null {
  if (href.length > 2048 || href.includes('\\') || href.startsWith('#')) return null
  const url = URL.parse(href, base)
  if (!url || url.username || url.password || !origins.includes(url.origin)) return null
  if (!entry.test(url.pathname) && !legal.has(url.pathname)) return null
  return url.origin + url.pathname
}

async function certificate(origin: string) {
  const url = new URL(origin)
  const address = await resolvePublicSource(url)
  return new Promise<number>((ok, fail) => {
    const socket = connect({
      host: address.address,
      port: 443,
      servername: url.hostname,
      rejectUnauthorized: true,
    })
    socket.setTimeout(8000, () => socket.destroy(Error('TLS timeout')))
    socket.once('error', fail)
    socket.once('secureConnect', () => {
      const until = Date.parse(socket.getPeerCertificate().valid_to)
      socket.end()
      ok(Math.floor((until - Date.now()) / 86400000))
    })
  })
}

export interface SiteSnapshot {
  site: SiteId
  days: number | null
  robots: boolean
  sitemap: boolean
  checked: number
  homeFailures: number
  broken: number
  incomplete: boolean
  examples: string[]
}
type Download = (url: URL, kind: 'source' | 'page' | 'sitemap') => Promise<string>
type Source = {
  download: Download
  days: (origin: string) => Promise<number>
  pause: () => Promise<void>
}

async function inspectPage(page: Page, html: string, site: SiteId, path: string) {
  const expected = path.split('/')[1]
  const result = await page.evaluate((source) => {
    const doc = new DOMParser().parseFromString(source, 'text/html')
    const links = doc.querySelectorAll('a[href]')
    return {
      lang: doc.documentElement.lang,
      site: doc.documentElement.getAttribute('data-site'),
      heading: doc.querySelector('h1') !== null,
      overflow: links.length > 1000,
      hrefs: Array.from(links)
        .slice(0, 1000)
        .map((a) => a.getAttribute('href') ?? ''),
    }
  }, html)
  if (result.site !== site || result.lang !== expected || !result.heading)
    throw Error('Unexpected page')
  return result
}

export async function inspectSites(page: Page, source: Source): Promise<SiteSnapshot[]> {
  const states = siteIds.map((site): SiteSnapshot => ({
    site,
    days: null,
    robots: false,
    sitemap: false,
    checked: 0,
    homeFailures: 0,
    broken: 0,
    incomplete: false,
    examples: [],
  }))
  const queue = new Set<string>()
  const sizes = new Map<string, number>()
  const schedule = (url: string) => {
    if (queue.has(url)) return
    const origin = new URL(url).origin
    const n = sizes.get(origin) ?? 0
    if (n >= limit) {
      states[origins.indexOf(origin)].incomplete = true
      return
    }
    sizes.set(origin, n + 1)
    queue.add(url)
  }
  const deadline = Date.now() + 12 * 60 * 1000
  for (const row of states) {
    const origin = siteBaseUrl(sites[row.site])
    for (const lang of locales) schedule(origin + '/' + lang)
    const expected = staticPages(row.site).flatMap(({ path, locales }) =>
      locales.map((lang) => origin + '/' + lang + path),
    )
    for (const url of expected) if (pageAddress(origin, url) === url) schedule(url)
    try {
      const days = await source.days(origin)
      row.days = Number.isSafeInteger(days) ? days : null
    } catch {
      row.days = null
    }
    try {
      const robots = await source.download(new URL(origin + '/robots.txt'), 'source')
      const lines = robots.split(/\r?\n/).map((line) => line.trim())
      row.robots =
        lines.includes('Sitemap: ' + origin + '/sitemap.xml') &&
        lines.includes('Disallow: /admin') &&
        lines.includes('Disallow: /api/') &&
        !lines.includes('Disallow: /')
    } catch {
      row.robots = false
    }
    try {
      const xml = await source.download(new URL(origin + '/sitemap.xml'), 'sitemap')
      const entries = await sitemapLocations(page, xml)
      const list = new Set(entries)
      const permitted = entries.every(
        (url) => url.startsWith(origin + '/') && pageAddress(origin, url) === url,
      )
      row.sitemap =
        permitted && entries.length === list.size && expected.every((url) => list.has(url))
      if (permitted) for (const url of entries) schedule(url)
    } catch {
      row.sitemap = false
    }
  }
  const streak = new Map<SiteId, number>()
  for (const url of queue) {
    const { origin, pathname } = new URL(url)
    const row = states[origins.indexOf(origin)]
    if (Date.now() > deadline || (streak.get(row.site) ?? 0) >= 4) {
      row.incomplete = true
      continue
    }
    await source.pause()
    row.checked++
    try {
      const data = await inspectPage(
        page,
        await source.download(new URL(url), 'page'),
        row.site,
        pathname,
      )
      if (data.overflow) row.incomplete = true
      for (const link of data.hrefs) {
        const address = pageAddress(url, link)
        if (address) schedule(address)
      }
      streak.set(row.site, 0)
    } catch {
      if (pathname === '/en' || pathname === '/ru') row.homeFailures++
      row.broken++
      if (row.examples.length < 5) row.examples.push(pathname)
      streak.set(row.site, (streak.get(row.site) ?? 0) + 1)
    }
  }
  return states
}

export async function liveSites() {
  const browser = await launchSourceBrowser()
  try {
    const context = await browser.newContext({
      javaScriptEnabled: false,
      serviceWorkers: 'block',
      acceptDownloads: false,
      offline: true,
    })
    await context.route('**/*', (route) => route.abort())
    return await inspectSites(await context.newPage(), {
      download: downloadSource,
      days: certificate,
      pause: () => delay(300),
    })
  } finally {
    await browser.close()
  }
}

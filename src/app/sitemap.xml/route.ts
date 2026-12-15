import { getPayload } from 'payload'
import config from '@payload-config'

import { locales, routeLocales, fallbackLocale, type RouteLocale } from '@/i18n/config'
import { localesWithContent } from '@/i18n/translated'
import { resolveSiteId, sites, siteBaseUrl } from '@/site/config'
import { centerSlug } from '@/rescue/directory'
import { contentSite } from '@/content/contentTypes'
import { sectionsForSite } from '@/site/sections'
import { legalNav } from '@/site/legal'

/**
 * Карта сайта по локалям (M0-T10): абсолютные production-URL + hreflang + x-default,
 * согласованные с canonical/alternates страниц (см. `i18n/alternates.ts`).
 *
 * Мультидомен (M0-T08): sealife.info и sealrescue.info обслуживает одно приложение,
 * поэтому набор URL зависит от хоста запроса. `/sitemap.xml` содержит точку и НЕ
 * переписывается прокси (см. matcher в `proxy.ts`) — host читаем прямо из запроса.
 * `?site=` — дев/превью-override, как в proxy; в проде хватает домена.
 *
 * Главные, разделы, legal и опубликованные детали для соответствующего домена.
 * `styleguide` не в `sections.ts` и потому не попадает сюда автоматически; у него свой `noindex`.
 */
export const dynamic = 'force-dynamic'

/**
 * `locales` — в каких route-локалях страница существует.
 * Контентные страницы живут в `ru`/`en`; legal — ещё и в `de` (немецкие Impressum/Datenschutz
 * реально отдаются, см. `i18n/alternates.ts`).
 */
type SitemapPage = { path: string; lastmod?: string; locales: readonly RouteLocale[] }

const escapeXml = (value: string): string =>
  value.replace(/[&<>"']/g, (c) =>
    c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&apos;',
  )

/**
 * Один `<url>` для конкретной локали страницы + hreflang-альтернативы (вкл. self и x-default).
 *
 * CR-01: перечисляются только локали, в которых страница РЕАЛЬНО существует. Раньше на каждую
 * запись вешался полный набор ru+en независимо от того, переведён документ или нет, — то есть
 * sitemap звал поисковик на страницу, которая теперь отдаёт 404.
 */
function renderUrl(base: string, page: SitemapPage, locale: RouteLocale): string {
  const available = page.locales
  const xDefault = available.includes(fallbackLocale) ? fallbackLocale : available[0]
  const links = [
    ...routeLocales
      .filter((alt) => available.includes(alt))
      .map((alt) => ({ hreflang: alt as string, target: alt as string })),
    ...(xDefault ? [{ hreflang: 'x-default', target: xDefault as string }] : []),
  ]
    .map(
      ({ hreflang, target }) =>
        `    <xhtml:link rel="alternate" hreflang="${hreflang}" href="${escapeXml(`${base}/${target}${page.path}`)}" />`,
    )
    .join('\n')

  return [
    '  <url>',
    `    <loc>${escapeXml(`${base}/${locale}${page.path}`)}</loc>`,
    links,
    ...(page.lastmod ? [`    <lastmod>${page.lastmod}</lastmod>`] : []),
    '  </url>',
  ].join('\n')
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const siteId = resolveSiteId(request.headers.get('host'), url.searchParams.get('site'))
  const site = sites[siteId]
  const base = siteBaseUrl(site)

  const pages: SitemapPage[] = [
    // Главная — в каждой контент-локали всегда.
    { path: '', locales },
    // Разделы сайта: их набор и есть структура сайта, поэтому берём из того же источника,
    // что и навигация с route-guard'ами (CR-09). `nav: false` тоже включаем — это настоящие
    // страницы, просто не вынесенные в основное меню.
    ...sectionsForSite(siteId)
      .filter((s) => !s.mockBacked)
      .map((s) => ({ path: `/${s.slug}`, locales })),
    // Legal — единственные страницы, которые существуют ещё и на `de` (§5 DDG / §18 MStV).
    ...legalNav.en.map((doc) => ({ path: `/${doc.slug}`, locales: routeLocales })),
  ]

  if (siteId === 'sealrescue') {
    try {
      const payload = await getPayload({ config })
      const centers = await payload.find({
        collection: 'rescue-centers',
        where: { _status: { equals: 'published' } },
        overrideAccess: false,
        draft: false,
        select: { slug: true, updatedAt: true },
        pagination: false,
        depth: 0,
      })
      // Emergency contacts are available even if the description hasn't been translated.
      for (const center of centers.docs) {
        if (centerSlug(center.slug))
          pages.push({
            path: '/rescue-centers/' + center.slug,
            locales,
            lastmod: new Date(center.updatedAt).toISOString().slice(0, 10),
          })
      }
    } catch {
      // Keep safety advice and static sections discoverable during an outage.
    }
  }

  if (siteId === contentSite) {
    try {
      const payload = await getPayload({ config })
      const published = { _status: { equals: 'published' as const } }

      // CR-01: slug канонический и общий для локалей, но ПЕРЕВОД — нет. Считаем, в каких
      // локалях документ реально существует, тем же хелпером, что и hreflang страницы:
      // разойдись они — hreflang перестал бы быть взаимным.
      const contentLocales = await localesWithContent(payload, 'content', published)
      const speciesLocales = await localesWithContent(payload, 'species', published)

      const { docs } = await payload.find({
        collection: 'content',
        where: published,
        // CR-05: порядок — по дате выхода. А вот `lastmod` ниже ОСТАЁТСЯ `updatedAt`, и это не
        // недосмотр: lastmod по определению «когда последний раз менялось», то есть именно правка.
        sort: '-publishedAt',
        depth: 0,
        pagination: false,
      })
      for (const doc of docs) {
        const available = [...(contentLocales.get(doc.slug) ?? [])]
        if (available.length === 0) continue // не переведён нигде — в карте сайта ему не место
        pages.push({
          path: `/${doc.slug}`,
          lastmod: new Date(doc.updatedAt).toISOString().slice(0, 10),
          locales: available,
        })
      }

      // Игры: у деталей есть публичная страница, и она payload-backed так же, как контент.
      const gameLocales = await localesWithContent(payload, 'games', published)
      const games = await payload.find({
        collection: 'games',
        where: published,
        sort: 'order',
        depth: 0,
        pagination: false,
      })
      for (const doc of games.docs) {
        const available = [...(gameLocales.get(doc.slug) ?? [])]
        if (available.length === 0) continue
        pages.push({
          path: `/games/${doc.slug}`,
          lastmod: new Date(doc.updatedAt).toISOString().slice(0, 10),
          locales: available,
        })
      }

      // Тюленепедия (M1-T03): виды живут на /species/[slug].
      const species = await payload.find({
        collection: 'species',
        where: published,
        sort: '-updatedAt',
        depth: 0,
        pagination: false,
      })
      for (const doc of species.docs) {
        const available = [...(speciesLocales.get(doc.slug) ?? [])]
        if (available.length === 0) continue
        pages.push({
          path: `/species/${doc.slug}`,
          lastmod: new Date(doc.updatedAt).toISOString().slice(0, 10),
          locales: available,
        })
      }
    } catch {
      // Карта сайта не должна падать из-за БД — отдаём хотя бы страницы из кода.
    }
  }

  const body =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' +
    pages
      .flatMap((page) =>
        // <loc> только для локалей, где страница есть (CR-01).
        routeLocales.filter((l) => page.locales.includes(l)).map((l) => renderUrl(base, page, l)),
      )
      .join('\n') +
    '\n</urlset>\n'

  return new Response(body, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=0, s-maxage=3600',
    },
  })
}

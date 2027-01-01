import { locales, routeLocales, type RouteLocale } from '../i18n/config'
import type { SiteId } from './config'
import { legalNav } from './legal'
import { sectionsForSite } from './sections'

/** Общий список статических страниц для sitemap и SEO-аудита. Пути без префикса языка. */
export function staticPages(siteId: SiteId): { path: string; locales: readonly RouteLocale[] }[] {
  return [
    { path: '', locales },
    ...(siteId === 'sealife'
      ? [
          { path: '/generators', locales },
          { path: '/quiet-cove', locales },
        ]
      : []),
    // Включаем и разделы вне основного меню. Страницы с демонстрационными данными пропускаем.
    ...sectionsForSite(siteId)
      .filter((section) => !section.mockBacked)
      .map((section) => ({ path: `/${section.slug}`, locales })),
    ...(siteId === 'sealife' ? [{ path: '/daily', locales }] : []),
    // У юридических документов общий slug, и только они доступны ещё и на немецком.
    ...legalNav.en.map((doc) => ({ path: `/${doc.slug}`, locales: routeLocales })),
  ]
}

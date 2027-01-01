import type { Locale } from '@/i18n/config'
import { niche } from './niche'
import type { SiteId } from './config'

/**
 * Разделы публичных сайтов. Единый источник для:
 *  - навигации в header (nav: true),
 *  - route-guard'ов: раздел рендерится ТОЛЬКО на своём сайте (sealife-раздел на
 *    sealrescue → 404 и наоборот; см. getSection в route-файлах),
 *  - заголовков/intro страниц-оболочек.
 */
export interface SectionDef {
  slug: string
  site: SiteId
  nav: boolean // показывать в header-навигации
  hasDetail: boolean // есть ли вложенный /[slug]
  label: Record<Locale, string> // короткая подпись для nav
  title: Record<Locale, string> // H1 страницы
  intro: Record<Locale, string> // лид-абзац
  /** Не включать разделы с демонстрационными данными в sitemap или индекс. */
  mockBacked?: true
}

export const sectionRoutes = [
  {
    slug: 'articles',
    site: 'sealife',
    nav: true,
    hasDetail: true,
  },
  {
    slug: 'news',
    site: 'sealife',
    nav: true,
    hasDetail: true,
  },
  {
    slug: 'memes',
    site: 'sealife',
    nav: true,
    hasDetail: false,
  },
  {
    slug: 'quizzes',
    site: 'sealife',
    nav: true,
    hasDetail: true,
  },
  {
    slug: 'games',
    site: 'sealife',
    nav: true,
    hasDetail: true,
  },
  {
    slug: 'species',
    site: 'sealife',
    nav: true,
    hasDetail: true,
  },
  {
    slug: 'what-to-do',
    site: 'sealrescue',
    nav: true,
    hasDetail: false,
  },
  {
    slug: 'rescue-centers',
    site: 'sealrescue',
    nav: true,
    hasDetail: true,
  },
  {
    slug: 'report',
    site: 'sealrescue',
    nav: true,
    hasDetail: false,
  },
  {
    slug: 'rescue-quest',
    site: 'sealrescue',
    nav: false, // достижим из «Что делать» и с главной, не грузим основную навигацию
    hasDetail: false,
  },
] as const satisfies readonly Pick<SectionDef, 'slug' | 'site' | 'nav' | 'hasDetail'>[]

export const sectionDefs: SectionDef[] = sectionRoutes.map((route) => ({
  ...niche.sections[route.slug],
  ...route,
}))

export const sectionsForSite = (site: SiteId): SectionDef[] =>
  sectionDefs.filter((s) => s.site === site)

export const navSectionsForSite = (site: SiteId): SectionDef[] =>
  sectionsForSite(site).filter((s) => s.nav)

/** Раздел по сайту+slug. undefined ⇒ раздел не принадлежит сайту ⇒ route-guard даёт 404. */
export const getSection = (site: SiteId, slug: string): SectionDef | undefined =>
  sectionDefs.find((s) => s.site === site && s.slug === slug)

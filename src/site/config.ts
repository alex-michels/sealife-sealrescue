import { niche, siteForHost } from './niche'
import type { Locale } from '@/i18n/config'

/**
 * Мультидомен в одном Next (M0-T08). Один бэкенд/CMS, два публичных сайта:
 * sealife.info (медиа-хаб, игривый) и sealrescue.info (спасение, серьёзный).
 *
 * Сайт определяется по хосту в `proxy.ts` и подставляется как внутренний
 * сегмент маршрута [site] (URL пользователя остаётся чистым: /ru/…, не /sealife/ru/…).
 */
export const siteIds = ['sealife', 'sealrescue'] as const
export type SiteId = (typeof siteIds)[number]

export interface SiteConfig {
  id: SiteId // = режим дизайна; ставится как [data-site] на <html>
  domain: string
  brand: Record<Locale, string>
  tagline: Record<Locale, string>
}

export const sites: Record<SiteId, SiteConfig> = {
  sealife: { ...niche.sites.sealife, id: 'sealife' },
  sealrescue: { ...niche.sites.sealrescue, id: 'sealrescue' },
}

export const defaultSite: SiteId = 'sealife'

export const isSite = (value: string): value is SiteId =>
  (siteIds as readonly string[]).includes(value)

/**
 * Хост → сайт. `override` (?site= / cookie) — только для локалки/превью,
 * где нет двух реальных доменов.
 */
export function resolveSiteId(host?: string | null, override?: string | null): SiteId {
  if (override && isSite(override)) return override
  return host ? siteForHost(niche, host) : defaultSite
}

/** Абсолютный origin сайта — для canonical/hreflang (production-URL даже в деве). */
export const siteBaseUrl = (site: SiteConfig): string => `https://${site.domain}`

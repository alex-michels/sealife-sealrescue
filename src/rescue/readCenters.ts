import { cache } from 'react'
import { getPayload } from 'payload'
import config from '@payload-config'
import type { Locale } from '@/i18n/config'
import { centerSlug, publicCenter } from './directory'

/** One request-scoped read for the page and its metadata. No cross-request caching of trust. */
export const readCenters = cache(async (locale: Locale, slug?: string) => {
  if (slug !== undefined && !centerSlug(slug)) return []
  const payload = await getPayload({ config })
  // Only the blurb is localized. A missing translation must not hide a rescue contact.
  const { docs } = await payload.find({
    collection: 'rescue-centers',
    where: { _status: { equals: 'published' }, ...(slug ? { slug: { equals: slug } } : {}) },
    draft: false,
    overrideAccess: false,
    locale,
    fallbackLocale: false,
    depth: 0,
    pagination: false,
    sort: ['country', 'region', 'name'],
  })
  const centers = docs.filter((center) => centerSlug(center.slug))
  const idsFor = (center: (typeof docs)[number]) =>
    (center.sources ?? []).map((source) => (typeof source === 'number' ? source : source.id))
  const ids = [...new Set(centers.flatMap(idsFor))]
  // sources.read is staff-only. Limit this server-side join to IDs on published records.
  const sources = ids.length
    ? (
        await payload.find({
          collection: 'sources',
          where: { id: { in: ids }, type: { equals: 'official' } },
          select: { url: true, trustLevel: true, type: true, lastFetchedAt: true },
          depth: 0,
          pagination: false,
          overrideAccess: true,
        })
      ).docs
    : []
  const byId = new Map(sources.map((source) => [source.id, source]))
  const now = Date.now()
  return centers.map((center) =>
    publicCenter(
      center,
      idsFor(center).flatMap((id) => {
        const source = byId.get(id)
        return source ? [source] : []
      }),
      now,
    ),
  )
})

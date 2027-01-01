import type { RescueCenter, Source } from '@/payload-types'

import type { Locale } from '@/i18n/config'
import { checkFields, fingerprint, scopeFor, sourceId } from './verification'

// Editorial policy for the public badge. A date alone is never confirmation.
const MAX_AGE_MS = 90 * 86_400_000
const MIN_CONFIDENCE = 0.8

export function centerSlug(slug: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length <= 200
}

export function externalURL(value?: string | null): URL | null {
  if (!value || !/^https?:\/\//i.test(value)) return null
  const url = URL.parse(value)
  if (!url || url.username || url.password || !url.hostname.includes('.') || url.port) return null
  return url
}

export function phoneLink(value?: string | null): string | null {
  if (!value || !/^\+?[\d ()-]+$/.test(value.trim())) return null
  // A local trunk prefix in brackets may not be dialled from abroad.
  if (value.trim().startsWith('+') && value.includes('(0)')) return null
  const number = value.trim().replace(/[ ()-]/g, '')
  return /^\+?\d{5,15}$/.test(number) ? 'tel:' + number : null
}

export function coordinates(point: RescueCenter['location']): [number, number] | null {
  if (!point) return null
  const [lng, lat] = point
  return Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lng) <= 180 && Math.abs(lat) <= 90
    ? [lng, lat]
    : null
}

export function directions({ location, address, country, dispatchOnly }: RescueCenter) {
  if (dispatchOnly) return null
  const point = coordinates(location)
  if (point) return 'https://www.openstreetmap.org/directions?to=' + point[1] + '%2C' + point[0]
  if (!address?.trim()) return null
  return (
    'https://www.openstreetmap.org/search?query=' + encodeURIComponent(address + ', ' + country)
  )
}

type Evidence = Pick<Source, 'id' | 'url' | 'type' | 'trustLevel' | 'lastFetchedAt'>

export function publicCenter(
  center: RescueCenter,
  evidence: Evidence[],
  now: number,
  locale: Locale = 'en',
) {
  const recent = (date?: string | null) => {
    const age = date ? now - Date.parse(date) : NaN
    return age >= 0 && age <= MAX_AGE_MS
  }
  // Staff-only source records: expose only the official origin. Never forward a query,
  // private path, credentials, internal notes, or an arbitrary social/news URL.
  const official = evidence.flatMap((source) => {
    const url = externalURL(source.url)
    if (
      source.type !== 'official' ||
      (source.trustLevel ?? 0) < MIN_CONFIDENCE ||
      url?.protocol !== 'https:' ||
      !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname)
    )
      return []
    return [{ source, origin: url.origin, current: recent(source.lastFetchedAt) }]
  })
  const confirmed =
    center.status === 'active' &&
    recent(center.verifiedByHumanAt) &&
    (center.verificationScore ?? 0) >= MIN_CONFIDENCE &&
    official.some((source) => source.current)
  const status: RescueCenter['status'] =
    center.status === 'active' && !confirmed ? 'needs_check' : center.status
  const website =
    status === 'link_broken' || center.websiteStatus === 'broken'
      ? null
      : externalURL(center.website)?.href
  const verifiedFields = checkFields.filter((field) => {
    if (!confirmed || (field === 'website' && !website)) return false
    const checks = (center.fieldChecks ?? []).filter(
      (c) => c.field === field && c.scope === scopeFor(field, locale),
    )
    if (checks.length !== 1) return false
    const check = checks[0]
    const id = sourceId(check)
    const evidence = official.find((s) => s.current && s.source.id === id)
    return Boolean(
      evidence &&
      check.fingerprint &&
      recent(check.checkedAt) &&
      check.confidence >= MIN_CONFIDENCE &&
      check.confidence <= 1 &&
      check.fingerprint === fingerprint(center, check, evidence.source.url),
    )
  })
  return {
    ...center,
    provenance: center.description?.root?.children?.length
      ? {
          aiAssisted: center.provenance?.aiAssisted === true,
          aiTranslated: center.provenance?.aiTranslated === true,
          aiChecked: center.provenance?.aiChecked === true,
          humanReviewed: center.provenance?.humanReviewed === true,
          reviewedAt: center.provenance?.humanReviewed ? center.provenance.reviewedAt : undefined,
          sourceVerified: verifiedFields.includes('description'),
        }
      : undefined,
    fieldChecks: undefined,
    verifiedFields,
    status,
    sources: undefined,
    sourceOrigins: [...new Set(official.map((s) => s.origin))],
    location: coordinates(center.location),
    phoneHref: phoneLink(center.phone),
    emergencyHref: phoneLink(center.emergencyPhone),
    website,
    socialLinks: (center.socialLinks ?? []).flatMap(({ platform, url }) => {
      const href = externalURL(url)?.href
      return href ? [{ platform, url: href }] : []
    }),
    verifiedByAgentAt:
      confirmed && recent(center.verifiedByAgentAt) ? center.verifiedByAgentAt : null,
    verifiedByHumanAt: confirmed ? center.verifiedByHumanAt : null,
  }
}

export type PublicCenter = ReturnType<typeof publicCenter>

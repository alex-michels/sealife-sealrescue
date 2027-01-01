import { createHash } from 'node:crypto'
import type { CollectionBeforeChangeHook } from 'payload'
import type { RescueCenter } from '../payload-types'

export const checkFields = [
  'phone',
  'emergencyPhone',
  'website',
  'address',
  'location',
  'operatingHours',
  'serviceArea',
  'description',
  'dispatchOnly',
  'operatorType',
  'email',
  'socialLinks',
] as const
type Field = (typeof checkFields)[number]
type Check = NonNullable<RescueCenter['fieldChecks']>[number]

export function scopeFor(field: Field, locale: string) {
  return field === 'description' || field === 'serviceArea' || field === 'operatingHours'
    ? locale
    : 'shared'
}

export function sourceId(check: Check) {
  return typeof check.source === 'number' ? check.source : check.source?.id
}

// Postgres jsonb may reorder object keys. Preserve the order of Lexical children.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (value !== null && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical((value as Record<string, unknown>)[key])]),
    )
  return value
}

// Ignore Payload row IDs. Bind a check to the center, its exact value, the evidence
// URL (including the path) and the human assessment. No source URL is copied to the center.
export function fingerprint(center: Partial<RescueCenter>, check: Check, url: string) {
  const { field, scope, checkedAt, confidence } = check
  const value =
    field === 'socialLinks'
      ? center.socialLinks?.map(({ platform, url }) => [platform, url])
      : field === 'description'
        ? canonical(center.description)
        : center[field]
  const time = Date.parse(checkedAt)
  if (
    value == null ||
    (typeof value === 'string' && !value.trim()) ||
    (Array.isArray(value) && !value.length) ||
    !Number.isFinite(time) ||
    (field === 'description' && !center.description?.root?.children?.length) ||
    (field === 'operatorType' && value === 'unknown')
  )
    return null
  return createHash('sha256')
    .update(
      JSON.stringify([
        center.slug,
        center.name,
        center.country,
        center.region || null,
        field,
        scope,
        value,
        time,
        confidence,
        sourceId(check),
        url,
      ]),
    )
    .digest('hex')
}

// Only editors/admins can write centers. Re-saving the form, including from the
// other language, must never silently sign a different phone or source.
export const bindFieldChecks: CollectionBeforeChangeHook<RescueCenter> = async ({
  data,
  originalDoc,
  req,
}) => {
  if (
    originalDoc &&
    data.website !== undefined &&
    data.website !== originalDoc.website &&
    data.websiteStatus !== 'broken'
  )
    data.websiteStatus = 'unknown'
  if (!data.fieldChecks?.length) return data
  const center = { ...originalDoc, ...data }
  const ids = (center.sources ?? []).map((s) => (typeof s === 'number' ? s : s.id))
  const { docs } = ids.length
    ? await req.payload.find({
        collection: 'sources',
        where: { id: { in: ids } },
        select: { url: true },
        depth: 0,
        pagination: false,
        req,
        overrideAccess: true,
      })
    : { docs: [] }
  const urls = new Map(docs.map((s) => [s.id, s.url]))
  for (const check of data.fieldChecks) {
    const previous = originalDoc?.fieldChecks?.find(
      (c) => (c.id && c.id === check.id) || (c.field === check.field && c.scope === check.scope),
    )
    const url = urls.get(sourceId(check))
    if (previous && Date.parse(previous.checkedAt) === Date.parse(check.checkedAt)) {
      check.fingerprint = previous.fingerprint ?? null
    } else {
      check.fingerprint =
        url && check.scope === scopeFor(check.field, req.locale ?? 'en')
          ? fingerprint(center, check, url)
          : null
    }
  }
  return data
}

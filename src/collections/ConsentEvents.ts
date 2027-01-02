import type { CollectionConfig, PayloadRequest } from 'payload'
import { z } from 'zod'
import { createMinuteLimiter, readPublicJson, sameOrigin } from '../endpoints/publicRequest'
import { siteIds, sites } from '../site/config'
import { locales } from '../i18n/config'
import { CONSENT_VERSION } from '../site/consentVersion'

const limit = createMinuteLimiter(40, 1000)
const choice = z
  .strictObject({
    site: z.enum(siteIds),
    language: z.enum(locales),
    purpose: z.enum(['analytics', 'reactions']),
    decision: z.enum(['granted', 'denied', 'withdrawn']),
    method: z.enum(['banner', 'settings', 'reaction', 'reject_all']),
    revision: z.int().positive(),
  })
  .refine(
    (row) =>
      row.revision === CONSENT_VERSION[row.purpose] &&
      !(row.site !== 'sealife' && row.purpose === 'reactions') &&
      !(row.method === 'banner' && (row.purpose !== 'analytics' || row.decision === 'withdrawn')) &&
      !(row.method === 'reaction' && row.purpose !== 'reactions') &&
      !(row.method === 'reject_all' && row.decision === 'granted'),
  )

function reply(status: number, retry = 0) {
  return new Response(null, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      ...(retry ? { 'Retry-After': String(retry) } : {}),
    },
  })
}

export function expiryDay(now: Date) {
  return new Date(now.getTime() - 179 * 86_400_000).toISOString().slice(0, 10)
}

// No visitor identifier, session, referrer, exact time, free text or record ID in responses.
// Only this route writes. One decision per row, immutable through all public and staff APIs.
export async function consentEvent(req: PayloadRequest) {
  if (!siteIds.some((id) => sameOrigin(req, sites[id].domain))) return reply(403)
  const retry = limit(req.headers)
  if (retry) return reply(429, retry)
  const request = await readPublicJson(req, 256)
  if (request.status !== 200) return reply(request.status)
  const parsed = choice.safeParse(request.value)
  if (!parsed.success) return reply(400)
  const data = parsed.data
  if (!sameOrigin(req, sites[data.site].domain)) return reply(403)
  const now = new Date()
  try {
    await req.payload.create({
      collection: 'consent-events',
      overrideAccess: true,
      data: { ...data, day: now.toISOString().slice(0, 10) },
    })
  } catch {
    return reply(503)
  }
  // Clean up incrementally without selecting any visitor data or touching live decisions.
  try {
    await req.payload.db.pool.query(
      'DELETE FROM consent_events WHERE id IN (SELECT id FROM consent_events WHERE day < $1 ORDER BY day LIMIT 100 FOR UPDATE SKIP LOCKED)',
      [expiryDay(now)],
    )
  } catch {
    req.payload.logger.error('EU-08 consent log retention check failed')
  }
  return reply(204)
}

export const ConsentEvents: CollectionConfig = {
  slug: 'consent-events',
  admin: { hidden: true },
  timestamps: false,
  lockDocuments: false,
  access: { read: () => false, create: () => false, update: () => false, delete: () => false },
  endpoints: [{ path: '/record', method: 'post', handler: consentEvent }],
  fields: [
    { name: 'day', type: 'text', required: true, index: true },
    { name: 'site', type: 'text', required: true },
    { name: 'language', type: 'text', required: true },
    { name: 'purpose', type: 'text', required: true },
    { name: 'decision', type: 'text', required: true },
    { name: 'method', type: 'text', required: true },
    { name: 'revision', type: 'number', required: true },
  ],
}

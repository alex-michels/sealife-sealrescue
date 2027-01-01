import type { Payload } from 'payload'
import { z } from 'zod'
import { createMinuteLimiter, readPublicJson, sameOrigin } from '../endpoints/publicRequest'
import { locales } from '../i18n/config'
import { siteIds, sites } from '../site/config'
import { currentResults, type SearchItem } from './catalog'
import { searchEnabled, searchHints } from './client'

export type SearchResponse = { results: SearchItem[]; more: boolean }
const request = z.strictObject({
  site: z.enum(siteIds),
  locale: z.enum(locales),
  page: z.int().min(1).max(10),
  q: z
    .string()
    .trim()
    .min(2)
    .max(70)
    .regex(/^[\p{L}\p{M}][\p{L}\p{M} '’-]+$/u)
    .refine((text) => (text.match(/\p{L}/gu)?.length ?? 0) >= 2)
    .transform((text) => text.normalize('NFC').replace(/ +/g, ' ')),
})
const retryAfter = createMinuteLimiter(24, 480)
const respond = (status: number, retry?: number, data?: SearchResponse) =>
  Response.json(data ?? {}, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
      ...(retry ? { 'Retry-After': String(retry) } : {}),
    },
  })

export async function searchPost(
  req: Request,
  get: () => Promise<Payload>,
  env: Record<string, string | undefined> = process.env,
  send: typeof fetch = fetch,
  rate = retryAfter,
) {
  if (!searchEnabled(env)) return respond(404)
  const retry = rate(req.headers)
  if (retry) return respond(429, retry)
  const body = await readPublicJson(req, 512)
  if (body.status !== 200) return respond(body.status)
  const result = request.safeParse(body.value)
  if (!result.success) return respond(400)
  const { site, locale, q, page } = result.data
  if (!sameOrigin(req, sites[site].domain)) return respond(403)
  try {
    const { ids, more } = await searchHints({ site, locale }, q, page, env, send)
    const results = ids.length ? await currentResults(await get(), { site, locale }, ids) : []
    return respond(200, undefined, { results, more })
  } catch {
    // Avoid logging queries, backend responses, keys or stack traces to the visitor.
    return respond(503)
  }
}

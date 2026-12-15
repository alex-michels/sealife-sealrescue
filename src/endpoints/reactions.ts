import { sql } from '@payloadcms/db-postgres'
import type { Endpoint, PayloadRequest } from 'payload'
import { z } from 'zod'
import { contentSite, feedTypes } from '../content/contentTypes'
import { reactionEmojis, reactionKey } from '../content/reactions'
import { locales } from '../i18n/config'
import { sites } from '../site/config'
import { createMinuteLimiter, readPublicJson } from './publicRequest'

const retryAfter = createMinuteLimiter(20, 600)
const input = z.strictObject({
  contentId: z.int().positive().max(2_147_483_647), // Payload's serial primary key
  locale: z.enum(locales),
  emoji: z.enum(reactionEmojis),
})

function sameOrigin({ headers, url }: PayloadRequest): boolean {
  const origin = headers.get('origin')
  const site = headers.get('sec-fetch-site')
  if (!origin || (site !== null && site !== 'same-origin')) return false

  // Caddy preserves Host but terminates TLS. Next's internal URL can name the
  // loopback listener or the machine. Never derive allowed hosts from X-Forwarded-*.
  const request = URL.parse(url ?? '')
  const host = headers.get('host')?.toLowerCase() ?? request?.host
  const domain = sites[contentSite].domain
  if (host === domain || host === `www.${domain}`) return origin === `https://${host}`

  const local = URL.parse(origin)
  return Boolean(
    local &&
    ['localhost', '127.0.0.1', '[::1]'].includes(local.hostname) &&
    local.host === host &&
    local.protocol === request?.protocol &&
    local.origin === origin,
  )
}

function failure(status: 400 | 404 | 413 | 415 | 429 | 503, retry?: number) {
  return Response.json(
    {},
    {
      status,
      headers: { 'Cache-Control': 'no-store', ...(retry && { 'Retry-After': String(retry) }) },
    },
  )
}

/** POST /api/reactions/increment. The only public write is +1 on a live, translated feed item. */
export const incrementReaction: Endpoint = {
  path: '/increment',
  method: 'post',
  handler: async (req) => {
    if (!sameOrigin(req)) return failure(400)
    const retry = retryAfter(req.headers)
    if (retry) return failure(429, retry)
    const body = await readPublicJson(req, 1024)
    if (body.status !== 200) return failure(body.status)
    const parsed = input.safeParse(body.value)
    if (!parsed.success) return failure(400)
    const { contentId, locale, emoji } = parsed.data

    try {
      // Apply the public gate even to authenticated staff. Match translatedWhere('title')
      // in this exact locale. Hold both rows until the increment commits so an unpublish
      // or removal of the translation cannot race a separate read and write.
      const { rows } = await req.payload.db.drizzle.execute(sql`
        WITH eligible AS (
          SELECT c.id
          FROM content AS c
          JOIN content_locales AS l ON l._parent_id = c.id AND l._locale = ${locale}
          WHERE c.id = ${contentId} AND c._status = 'published'
            AND c.type IN (${sql.join(
              feedTypes.map((type) => sql`${type}`),
              sql`, `,
            )})
            AND l.title IS NOT NULL AND l.title <> ''
          FOR SHARE OF c, l
        ), incremented AS (
          INSERT INTO reactions ("key", emoji, "count", created_at, updated_at)
          SELECT ${reactionKey(contentId)}, ${emoji}, 1, now(), now()
          FROM eligible
          ON CONFLICT ("key", emoji) DO UPDATE
            SET "count" = reactions."count" + 1, updated_at = now()
            WHERE reactions."count" BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER - 1}
              AND reactions."count" = trunc(reactions."count")
          RETURNING "count"
        )
        SELECT (SELECT "count" FROM incremented) AS "count" FROM eligible
      `)
      if (!rows.length) return failure(404)
      // NULL means an invalid or overflowing counter was left untouched.
      // pg can return a numeric column as a string.
      const count = Number(rows[0].count)
      if (!Number.isSafeInteger(count) || count < 1) return failure(503)
      return Response.json({ count }, { headers: { 'Cache-Control': 'no-store' } })
    } catch {
      // An interrupted response may follow a committed increment. Never retry a write.
      return failure(503)
    }
  },
}

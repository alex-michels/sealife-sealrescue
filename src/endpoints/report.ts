import type { Access, Endpoint } from 'payload'
import { z } from 'zod'
import { isEditor } from '../access/roles'
import { centerSlug, validHandle, validMessage } from '../report/fields'
import { publicLocation } from '../report/location'
import { verifyReportToken } from '../report/turnstile'
import { sites } from '../site/config'
import { createMinuteLimiter, readPublicJson, sameOrigin } from './publicRequest'

const retryAfter = createMinuteLimiter(5, 120)

const reportInput = z.strictObject({
  site: z.enum(['sealife', 'sealrescue']).default('sealrescue'),
  review: z
    .strictObject({
      kind: z.enum(['notice', 'appeal']),
      location: z.string().refine(publicLocation),
      confirmed: z.literal(true),
    })
    .optional(),
  submissionType: z.enum(['correction', 'new_center', 'report']),
  message: z.string().trim().refine(validMessage),
  nick: z.string().trim().refine(validHandle).optional(),
  center: z.string().regex(centerSlug).optional(),
  token: z.string().trim().min(1).max(2048).optional(),
})

// A Symbol cannot be supplied via JSON, GraphQL variables, or URL parameters.
const verifiedReport = Symbol('verifiedReport')
export const canCreateSubmission: Access = (args) =>
  args.req.context?.verifiedReport === verifiedReport || isEditor(args)

function reply(status: number, retry?: number) {
  return Response.json(
    { accepted: status === 201 },
    {
      status,
      headers: { 'Cache-Control': 'no-store', ...(retry && { 'Retry-After': String(retry) }) },
    },
  )
}

/** POST /api/user-submissions/submit — the only public path into the moderation queue. */
export const submitReport: Endpoint = {
  method: 'post',
  path: '/submit',
  handler: async (req) => {
    const retry = retryAfter(req.headers)
    if (retry) return reply(429, retry)
    const json = await readPublicJson(req, 16_384)
    if (json.status !== 200) return reply(json.status)
    const parsed = reportInput.safeParse(json.value)
    if (!parsed.success) return reply(400)
    const { submissionType, message, nick, token, center, review, site } = parsed.data
    // Older rescue clients may still send an unstructured report. It always goes to review.
    if (
      (site === 'sealife' && !review) ||
      (review && (submissionType !== 'report' || nick !== undefined || center !== undefined))
    )
      return reply(400)
    if (review && !sameOrigin(req, sites[site].domain)) return reply(403)
    const verification = await verifyReportToken(token, site)
    if (verification !== 'ok') return reply(verification === 'invalid' ? 403 : 503)

    try {
      // Only link a report to a publicly readable center, never to an arbitrary document ID.
      const related =
        center && submissionType !== 'new_center'
          ? (
              await req.payload.find({
                collection: 'rescue-centers',
                where: { slug: { equals: center } },
                limit: 1,
                depth: 0,
                select: { slug: true },
                overrideAccess: false,
              })
            ).docs[0]
          : undefined
      await req.payload.create({
        collection: 'user-submissions',
        overrideAccess: false,
        context: { verifiedReport },
        data: {
          submissionType,
          summary: message.split('\n')[0]!.slice(0, 100),
          content: message,
          contactHandle: nick || null,
          ...(review && { relatedCollection: 'site-' + review.kind, relatedId: review.location }),
          ...(related && { relatedCollection: 'rescue-centers', relatedId: String(related.id) }),
          status: 'pending',
        },
      })
      return reply(201)
    } catch {
      // Do not leak or log user data, tokens, or database exceptions.
      return reply(503)
    }
  },
}

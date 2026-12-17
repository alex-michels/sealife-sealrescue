import { APIError, type Endpoint } from 'payload'
import { z } from 'zod'
import { expectedSubmissionVersion } from '../hooks/moderation'
import { readPublicJson } from './publicRequest'

const decision = z.strictObject({
  status: z.enum(['pending', 'approved', 'rejected']),
  expectedUpdatedAt: z.iso.datetime(),
})
function reply(status: number) {
  return Response.json(
    { accepted: status === 200 },
    { status, headers: { 'Cache-Control': 'no-store' } },
  )
}

export const moderateSubmission: Endpoint = {
  path: '/:id/moderate',
  method: 'post',
  handler: async (req) => {
    if (!req.user || !['admin', 'editor'].includes(req.user.role)) return reply(403)
    const origin = req.headers.get('origin')
    if (origin && origin !== new URL(req.payload.config.serverURL || req.url!).origin)
      return reply(403)
    const id = Number(req.routeParams?.id)
    if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) return reply(400)
    const json = await readPublicJson(req, 1024)
    if (json.status !== 200) return reply(json.status)
    const parsed = decision.safeParse(json.value)
    if (!parsed.success) return reply(400)
    try {
      // The collection hook checks this revision while holding the row lock in Payload's transaction.
      await req.payload.update({
        collection: 'user-submissions',
        id,
        req,
        user: req.user,
        overrideAccess: false,
        overrideLock: false,
        context: { [expectedSubmissionVersion]: parsed.data.expectedUpdatedAt },
        depth: 0,
        data: { status: parsed.data.status },
      })
      return reply(200)
    } catch (error) {
      return reply(
        error instanceof APIError && [403, 404, 409, 423].includes(error.status)
          ? error.status
          : 503,
      )
    }
  },
}

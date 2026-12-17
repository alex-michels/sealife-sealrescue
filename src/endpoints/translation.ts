import type { Endpoint } from 'payload'
import { enqueueTranslation, prepareTranslation } from '../agents/translationReview'
import { enqueueRequest } from '../agents/translationContract'
import { ReviewError } from '../agents/proposalReview'
import { canTranslate } from '../hooks/translationAgent'

const response = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } })
export const translationEndpoints: Endpoint[] = (['get', 'post'] as const).map((method) => ({
  path: '/translate/:id',
  method,
  handler: async (req) => {
    if (req.user?.role !== 'agent' || !canTranslate(req.user.id))
      return response({ error: 'agent_required' }, 403)
    const id = Number(req.routeParams?.id)
    if (!Number.isSafeInteger(id) || id < 1) return response({ error: 'invalid_id' }, 400)
    try {
      if (method === 'get') return response(await prepareTranslation(req, id))
      const origin = req.headers.get('origin')
      if (origin && origin !== new URL(req.payload.config.serverURL || req.url!).origin)
        return response({ error: 'origin_forbidden' }, 403)
      const length = Number(req.headers.get('content-length'))
      if (!Number.isSafeInteger(length) || length <= 0 || length > 750000)
        return response({ error: 'invalid_size' }, 413)
      const body = await req.text!()
      if (Buffer.byteLength(body) > 750000) return response({ error: 'invalid_size' }, 413)
      const { runId, candidate } = enqueueRequest.parse(JSON.parse(body) as unknown)
      return response(await enqueueTranslation(req, id, runId, candidate))
    } catch (error) {
      if (error instanceof ReviewError) return response({ error: error.code }, error.status)
      return response({ error: 'translation_unavailable' }, 422)
    }
  },
}))

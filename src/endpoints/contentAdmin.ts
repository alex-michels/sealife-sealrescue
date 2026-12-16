import type { Endpoint } from 'payload'
import { ReviewError } from '../agents/proposalReview'
import { contentAdminRequest, queueContentAdmin } from '../agents/contentAdminReview'

export const contentAdminEndpoint: Endpoint = {
  method: 'post',
  path: '/content-admin/:id',
  handler: async (req) => {
    if (req.user?.role !== 'agent')
      return Response.json({ error: 'agent_required' }, { status: 403 })
    const origin = req.headers.get('origin')
    if (origin && origin !== new URL(req.payload.config.serverURL || req.url!).origin)
      return Response.json({ error: 'origin_forbidden' }, { status: 403 })
    const parentId = Number(req.routeParams?.id)
    const length = Number(req.headers.get('content-length'))
    if (
      !Number.isSafeInteger(parentId) ||
      parentId < 1 ||
      !Number.isSafeInteger(length) ||
      length < 1 ||
      length > 2048
    )
      return Response.json({ error: 'invalid_request' }, { status: 400 })
    try {
      const data = contentAdminRequest.parse(JSON.parse(await req.text!()) as unknown)
      const result = await queueContentAdmin(req, parentId, data)
      return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
    } catch (error) {
      return Response.json(
        { error: error instanceof ReviewError ? error.code : 'invalid_request' },
        { status: error instanceof ReviewError ? error.status : 400 },
      )
    }
  },
}

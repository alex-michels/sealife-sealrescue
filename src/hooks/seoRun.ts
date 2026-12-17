import { APIError, type CollectionBeforeChangeHook } from 'payload'
import { seoReportSchema } from '../agents/seoReport'

// A restricted report must not become readable by changing its agent name.
export const guardSeoRun: CollectionBeforeChangeHook = ({ data, originalDoc, operation, req }) => {
  const name = data.agentName ?? originalDoc?.agentName
  if (name !== 'seo' && originalDoc?.agentName !== 'seo') return data
  const user = req.user
  const denied = () => {
    throw new APIError('SEO run is restricted.', 403)
  }
  if (user?.role === 'translator' || (operation === 'update' && originalDoc?.agentName !== name))
    denied()
  if (user?.role === 'agent') {
    const allowed = process.env.SEO_AGENT_USER_ID
    if (allowed && allowed !== String(user.id)) denied()
    data.cost = 0
    data.proposalsCreated = 0
    if (operation === 'create') {
      if (data.status !== 'running' || data.finishedAt != null || data.logs != null) denied()
      data.startedAt = new Date().toISOString()
      // Only this account can finish the run. Replace the temporary owner on completion.
      data.logs = { ownerId: user.id }
      return data
    }
    if (
      originalDoc?.status !== 'running' ||
      originalDoc?.logs?.ownerId !== user.id ||
      (data.status !== 'failed' && data.status !== 'success')
    )
      denied()
    data.startedAt = originalDoc.startedAt
    data.finishedAt = new Date().toISOString()
    data.logs ??= null
  }
  const logs = data.logs === undefined ? originalDoc?.logs : data.logs
  const status = data.status ?? originalDoc?.status
  const parsed = seoReportSchema.safeParse(logs)
  if (
    (logs != null && !parsed.success) ||
    (status === 'success' && (!parsed.success || !parsed.data.complete)) ||
    (status === 'failed' && parsed.success && parsed.data.complete)
  )
    throw new APIError('Invalid SEO report.', 400)
  return data
}

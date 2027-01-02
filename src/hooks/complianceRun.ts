import { APIError, type CollectionBeforeChangeHook } from 'payload'
import { complianceReport, halfMonth } from '../agents/complianceReport'

export function isComplianceWorker(user?: { role?: string | null; id: number | string } | null) {
  const id = process.env.COMPLIANCE_AGENT_USER_ID
  return !!(id && /^[1-9]\d*$/.test(id) && user?.role === 'agent' && id === String(user.id))
}

export const guardComplianceRun: CollectionBeforeChangeHook = ({
  data,
  req,
  operation,
  originalDoc,
}) => {
  const name = data.agentName ?? originalDoc?.agentName
  const worker = isComplianceWorker(req.user)
  if (name !== 'compliance' && originalDoc?.agentName !== 'compliance') {
    if (worker || data.complianceWindow != null) throw new APIError('Reserved compliance run.', 403)
    return data
  }
  if (operation !== 'create' || !worker) throw new APIError('Compliance report is restricted.', 403)
  const parsed = complianceReport.safeParse(data.logs)
  const now = new Date()
  if (
    !parsed.success ||
    Date.parse(parsed.data.checkedAt) > now.getTime() + 30_000 ||
    now.getTime() - Date.parse(parsed.data.checkedAt) > 300_000 ||
    halfMonth(parsed.data.checkedAt) !== halfMonth(now.toISOString()) ||
    data.status !== (parsed.data.complete ? 'success' : 'failed')
  ) {
    throw new APIError('Invalid compliance report.', 400)
  }
  return {
    agentName: 'compliance',
    status: data.status,
    logs: parsed.data,
    complianceWindow: halfMonth(parsed.data.checkedAt),
    startedAt: parsed.data.startedAt,
    finishedAt: parsed.data.checkedAt,
    cost: 0,
    proposalsCreated: 0,
  }
}

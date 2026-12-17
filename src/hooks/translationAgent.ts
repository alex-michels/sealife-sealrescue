import { APIError, type CollectionBeforeChangeHook } from 'payload'
import { z } from 'zod'
import { APPLY_PROPOSAL, REVIEW_PROPOSAL } from './proposalLifecycle'

export const TRANSLATION_QUEUE = Symbol('translation-queue')
export const canTranslate = (id: number) =>
  !process.env.TRANSLATOR_AGENT_USER_ID || process.env.TRANSLATOR_AGENT_USER_ID === String(id)

function deny(): never {
  throw new APIError('Translation operation is restricted.', 403)
}

// No REST form edit may change an approved target or the citations displayed to a reviewer.
export const guardTranslation: CollectionBeforeChangeHook = ({
  data,
  originalDoc,
  context,
  operation,
}) => {
  if (
    data.proposalType !== 'stale_translation' &&
    originalDoc?.proposalType !== 'stale_translation'
  )
    return data
  const flags = context as Record<symbol, unknown>
  if (operation === 'create') {
    if (flags[TRANSLATION_QUEUE] !== true) return deny()
    return { ...data, status: 'pending' }
  }
  if (flags[APPLY_PROPOSAL] !== true && flags[REVIEW_PROPOSAL] !== true) return deny()
  return data
}

const finished = z.strictObject({
  event: z.enum(['queued', 'skipped', 'abstained', 'interrupted']),
  targetId: z.int().positive(),
  proposalId: z.int().positive().nullable(),
})
export const guardTranslatorRun: CollectionBeforeChangeHook = ({
  req,
  operation,
  data,
  originalDoc,
}) => {
  const name = data.agentName ?? originalDoc?.agentName
  if (name !== 'translator' && originalDoc?.agentName !== 'translator') return data
  if (req.user?.role !== 'agent' || !canTranslate(req.user.id) || name !== 'translator')
    return deny()
  if (operation === 'create') {
    if (data.status !== 'running' || data.logs != null || data.finishedAt != null) return deny()
    return {
      ...data,
      logs: { ownerId: req.user.id },
      startedAt: new Date().toISOString(),
      cost: 0,
      proposalsCreated: 0,
    }
  }
  const parsed = finished.safeParse(data.logs)
  if (
    originalDoc?.agentName !== 'translator' ||
    originalDoc?.status !== 'running' ||
    originalDoc?.logs?.ownerId !== req.user.id ||
    !parsed.success
  )
    return deny()
  const { event, proposalId } = parsed.data
  if (
    (event === 'queued') !== (proposalId !== null) ||
    data.status !== (event === 'interrupted' ? 'failed' : 'success')
  )
    return deny()
  return {
    ...data,
    startedAt: originalDoc.startedAt,
    finishedAt: new Date().toISOString(),
    cost: 0,
    proposalsCreated: proposalId === null ? 0 : 1,
    logs: { ...parsed.data, ownerId: req.user.id },
  }
}

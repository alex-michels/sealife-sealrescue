import { APIError, type CollectionBeforeChangeHook, type CollectionConfig } from 'payload'
import { z } from 'zod'
import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'

export const CONTENT_ADMIN_SUCCESS = Symbol('content-admin-success')

const owner = z.strictObject({ ownerId: z.int().positive(), parentId: z.int().positive() })
const completed = owner.extend({
  proposalId: z.int().positive().nullable(),
})
const packStart = z.strictObject({ event: z.literal('editorial-pack') })
const queued = z.strictObject({ event: z.literal('queued'), skipped: z.int().nonnegative() })
const interrupted = z.strictObject({
  event: z.literal('interrupted'),
  reconciliationRequired: z.literal(true),
})

function deny(): never {
  throw new APIError('Content Admin run is restricted.', 403)
}

export const guardContentAdminRun: CollectionBeforeChangeHook = async ({
  context,
  req,
  operation,
  data,
  originalDoc,
}) => {
  const name = data.agentName ?? originalDoc?.agentName
  if (name !== 'content_admin' && originalDoc?.agentName !== 'content_admin') return data
  if (name !== 'content_admin' || req.user?.role !== 'agent') return deny()
  const ownerId = req.user.id
  // The existing editorial pack importer also uses content_admin. Never accept its
  // completion payload for a news run, or allow the caller to switch run kinds.
  const pack =
    operation === 'create'
      ? packStart.safeParse(data.logs).success
      : originalDoc?.logs?.event === 'editorial-pack'
  const allowed = process.env.CONTENT_ADMIN_USER_ID
  if (!pack && allowed && allowed !== String(ownerId)) return deny()
  if (operation === 'create') {
    const logs = pack ? { event: 'editorial-pack', ownerId } : owner.safeParse(data.logs).data
    if (data.status !== 'running' || data.finishedAt != null || logs?.ownerId !== ownerId)
      return deny()
    return { ...data, logs, startedAt: new Date().toISOString(), cost: 0, proposalsCreated: 0 }
  }
  if (
    originalDoc?.agentName !== 'content_admin' ||
    originalDoc?.status !== 'running' ||
    originalDoc?.logs?.ownerId !== ownerId ||
    (data.status !== 'success' && data.status !== 'failed')
  )
    return deny()
  // Check again under lock. A failure PATCH can race a committed POST after a timeout.
  if (pack || data.status === 'failed') {
    const tx = await req.transactionID
    const db =
      tx &&
      (req.payload.db.sessions?.[tx]?.db as Pick<PostgresAdapter['drizzle'], 'execute'> | undefined)
    if (!db) return deny()
    const current = await db.execute(
      sql`SELECT id FROM agent_runs WHERE id=${originalDoc.id} AND status='running' FOR UPDATE`,
    )
    if (!current.rows.length) return deny()
  }
  const finished = {
    ...data,
    startedAt: originalDoc.startedAt,
    finishedAt: new Date().toISOString(),
    cost: 0,
  }
  if (pack) {
    const log = (data.status === 'success' ? queued : interrupted).safeParse(data.logs).data
    const count = z.int().nonnegative().safeParse(data.proposalsCreated).data
    if (!log || count === undefined) return deny()
    return { ...finished, proposalsCreated: count, logs: { ...log, ownerId } }
  }
  const logs = completed.safeParse(data.logs).data
  if (
    !logs ||
    logs.ownerId !== ownerId ||
    originalDoc.logs.parentId !== logs.parentId ||
    (data.status === 'success' &&
      (context as Record<symbol, unknown>)[CONTENT_ADMIN_SUCCESS] !== true) ||
    (data.status === 'failed' && logs.proposalId !== null)
  )
    return deny()
  return {
    ...finished,
    proposalsCreated: logs.proposalId === null ? 0 : 1,
    logs,
  }
}

export function withContentAdminAudit(collection: CollectionConfig): CollectionConfig {
  return {
    ...collection,
    hooks: {
      ...collection.hooks,
      beforeChange: [...(collection.hooks?.beforeChange ?? []), guardContentAdminRun],
    },
  }
}

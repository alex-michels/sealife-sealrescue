import { APIError, type CollectionBeforeChangeHook, type CollectionConfig } from 'payload'
import { z } from 'zod'
import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'

export const CONTENT_ADMIN_SUCCESS = Symbol('content-admin-success')

const owner = z.strictObject({ ownerId: z.int().positive(), parentId: z.int().positive() })
const completed = owner.extend({
  proposalId: z.int().positive().nullable(),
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
  const allowed = process.env.CONTENT_ADMIN_USER_ID
  if (
    name !== 'content_admin' ||
    req.user?.role !== 'agent' ||
    (allowed && allowed !== String(req.user.id))
  )
    return deny()
  if (operation === 'create') {
    if (
      data.status !== 'running' ||
      data.finishedAt != null ||
      owner.safeParse(data.logs).data?.ownerId !== req.user.id
    )
      return deny()
    return { ...data, startedAt: new Date().toISOString(), cost: 0, proposalsCreated: 0 }
  }
  const logs = completed.safeParse(data.logs).data
  if (
    !logs ||
    logs.ownerId !== req.user.id ||
    originalDoc?.logs?.ownerId !== req.user.id ||
    originalDoc.logs.parentId !== logs.parentId ||
    (data.status === 'success' &&
      (context as Record<symbol, unknown>)[CONTENT_ADMIN_SUCCESS] !== true) ||
    originalDoc?.agentName !== 'content_admin' ||
    originalDoc?.status !== 'running' ||
    (data.status !== 'success' && data.status !== 'failed') ||
    (data.status === 'failed' && logs.proposalId !== null)
  )
    return deny()
  // A failure PATCH may race with a committed POST whose response the worker never saw.
  if (data.status === 'failed') {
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
  return {
    ...data,
    startedAt: originalDoc.startedAt,
    finishedAt: new Date().toISOString(),
    cost: 0,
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

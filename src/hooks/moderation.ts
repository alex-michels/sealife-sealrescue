import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import {
  APIError,
  type CollectionBeforeChangeHook,
  type CollectionAfterChangeHook,
  type CollectionBeforeDeleteHook,
  type PayloadRequest,
} from 'payload'
import type { ModerationEvent, UserSubmission } from '../payload-types'

export const expectedSubmissionVersion = Symbol('expectedSubmissionVersion')
type Status = NonNullable<UserSubmission['status']>
const fields = [
  'submissionType',
  'summary',
  'content',
  'contactHandle',
  'relatedCollection',
  'relatedId',
] as const

// Require the parent transaction. The event and the submission must commit or roll back together.
async function lock(req: PayloadRequest, id: number) {
  const transaction = await req.transactionID
  const db =
    transaction &&
    (req.payload.db.sessions?.[transaction]?.db as
      Pick<PostgresAdapter['drizzle'], 'execute'> | undefined)
  if (!db) throw new APIError('Moderation transaction required.', 503)
  const result =
    await db.execute(sql`SELECT status, (extract(epoch from updated_at) * 1000)::bigint AS modified
    FROM user_submissions WHERE id = ${id} FOR UPDATE`)
  const row = result.rows[0]
  if (!row) throw new APIError('Submission not found.', 404)
  return { status: row.status as Status | null, modified: Number(row.modified) }
}

async function append(
  req: PayloadRequest,
  submissionId: number,
  action: ModerationEvent['action'],
  previousStatus: Status | null,
  nextStatus: Status | null,
) {
  if (!req.transactionID) throw new APIError('Moderation transaction required.', 503)
  const actor = req.user
  // Only this server hook can append events. No spread of user-supplied data or populated relations.
  await req.payload.create({
    collection: 'moderation-events',
    req,
    overrideAccess: true,
    depth: 0,
    data: {
      submissionId,
      action,
      previousStatus,
      nextStatus,
      actorId: actor && (actor.role === 'editor' || actor.role === 'admin') ? actor.id : null,
    },
  })
}

export const guardSubmission: CollectionBeforeChangeHook<UserSubmission> = async ({
  data,
  originalDoc,
  operation,
  req,
  context,
}) => {
  if (!req.transactionID) throw new APIError('Moderation transaction required.', 503)
  if (operation === 'create') return { ...data, status: 'pending' }
  if (!originalDoc) throw new APIError('Submission not found.', 404)
  const row = await lock(req, originalDoc.id)
  const expected = (context as Record<symbol, unknown>)[expectedSubmissionVersion]
  if (
    row.modified !== Date.parse(originalDoc.updatedAt) ||
    row.status !== (originalDoc.status ?? null) ||
    (expected !== undefined && expected !== originalDoc.updatedAt)
  )
    throw new APIError('Submission changed.', 409)

  const edited = fields.some(
    (key) => data[key] !== undefined && (data[key] ?? null) !== (originalDoc[key] ?? null),
  )
  // Changing the text or its attribution invalidates the previous decision, even in a combined PATCH.
  if (edited || data.status === null) data.status = 'pending'
  if (
    data.status !== undefined &&
    data.status !== row.status &&
    (!req.user || !['admin', 'editor'].includes(req.user.role))
  )
    throw new APIError('Editor required.', 403)
  if (expected !== undefined && data.status === row.status)
    throw new APIError('Already decided.', 409)
  return data
}

export const recordSubmission: CollectionAfterChangeHook<UserSubmission> = async ({
  doc,
  previousDoc,
  operation,
  req,
}) => {
  const before = operation === 'create' ? null : (previousDoc.status ?? null)
  const after = doc.status ?? null
  const action =
    operation === 'create'
      ? 'submitted'
      : before === after
        ? 'edited'
        : after === 'approved'
          ? 'approved'
          : after === 'rejected'
            ? 'rejected'
            : 'reopened'
  await append(req, doc.id, action, before, after)
}

export const recordSubmissionDeletion: CollectionBeforeDeleteHook = async ({ req, id }) => {
  const row = await lock(req, Number(id))
  await append(req, Number(id), 'deleted', row.status, null)
}

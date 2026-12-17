import { randomUUID } from 'node:crypto'
import { createLocalReq, getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { moderateSubmission } from '@/endpoints/moderation'
import config from '@/payload.config'
import type { User, UserSubmission } from '@/payload-types'

const run = `moderation-${randomUUID()}`
const actors = {} as Record<User['role'], User>
const ids: number[] = []
let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
  for (const role of ['admin', 'editor', 'translator', 'viewer', 'agent'] as const) {
    actors[role] = await payload.create({
      collection: 'users',
      data: { role, email: `${run}-${role}@test.local`, password: randomUUID() },
    })
  }
}, 120_000)

afterAll(async () => {
  if (!payload) return
  // Deletion emits a final audit row. Remove this run's events only after its submissions.
  if (ids.length) {
    await payload.delete({
      collection: 'user-submissions',
      where: { id: { in: ids } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'moderation-events',
      where: { submissionId: { in: ids } },
      overrideAccess: true,
    })
  }
  for (const user of Object.values(actors)) {
    await payload.delete({ collection: 'users', id: user.id, overrideAccess: true })
  }
  await payload.db.destroy?.()
}, 120_000)

type Decision = 'approved' | 'rejected'

async function submit(user?: User, status: Decision = 'approved') {
  const doc = await payload.create({
    collection: 'user-submissions',
    user,
    overrideAccess: !user,
    data: {
      submissionType: 'report',
      content: `${run} private report`,
      summary: `${run} private summary`,
      contactHandle: `@${run}`,
      status,
    },
  })
  ids.push(doc.id)
  expect(doc.status).toBe('pending')
  return doc
}

function update(id: number, data: Partial<UserSubmission>) {
  return payload.update({
    collection: 'user-submissions',
    id,
    user: actors.editor,
    overrideAccess: false,
    data,
  })
}

async function history(id: number, user = actors.editor) {
  const result = await payload.find({
    collection: 'moderation-events',
    where: { submissionId: { equals: id } },
    sort: 'id',
    pagination: false,
    user,
    overrideAccess: false,
  })
  return result.docs
}

async function decide(doc: UserSubmission, status: Decision, user?: User) {
  const req = new Request(`http://localhost:3000/api/user-submissions/${doc.id}/moderate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, expectedUpdatedAt: doc.updatedAt }),
  })
  const request = await createLocalReq({ req, user, context: {} }, payload)
  request.routeParams = { id: String(doc.id) }
  return moderateSubmission.handler(request)
}

it('allows only editors and admins to read events and nobody to forge or mutate them', async () => {
  const doc = await submit()
  const [event] = await history(doc.id, actors.admin)
  expect(event.action).toBe('submitted')
  expect(event.actorId ?? null).toBeNull()
  for (const user of [undefined, ...Object.values(actors)]) {
    const options = { collection: 'moderation-events' as const, overrideAccess: false, user }
    const forbidden = { name: 'Forbidden' }
    if (user?.role !== 'admin' && user?.role !== 'editor') {
      await expect(payload.find(options)).rejects.toMatchObject(forbidden)
      expect((await decide(doc, 'approved', user)).status).toBe(403)
    }
    await expect(
      payload.create({
        ...options,
        data: {
          submissionId: doc.id,
          actorId: actors.editor.id,
          action: 'approved',
          previousStatus: 'pending',
          nextStatus: 'approved',
        },
      }),
    ).rejects.toMatchObject(forbidden)
    await expect(
      payload.update({ ...options, id: event.id, data: { action: 'deleted' } }),
    ).rejects.toMatchObject(forbidden)
    await expect(payload.delete({ ...options, id: event.id })).rejects.toMatchObject(forbidden)
  }
  expect(await history(doc.id)).toEqual([event])
})

it.each(['approved', 'rejected'] as const)(
  'audits native CRUD, reopens edited %s submissions and retains history after deletion',
  async (status) => {
    const { id } = await submit(actors.admin, status)
    expect((await update(id, { content: `${run} edited` })).status).toBe('pending')
    expect((await update(id, { status })).status).toBe(status)
    expect((await update(id, { content: `${run} changed`, status })).status).toBe('pending')
    await payload.delete({
      collection: 'user-submissions',
      id,
      user: actors.editor,
      overrideAccess: false,
    })
    const events = await history(id)
    expect(
      events.map(({ action, actorId, previousStatus, nextStatus }) => [
        action,
        actorId,
        previousStatus ?? null,
        nextStatus ?? null,
      ]),
    ).toEqual([
      ['submitted', actors.admin.id, null, 'pending'],
      ['edited', actors.editor.id, 'pending', 'pending'],
      [status, actors.editor.id, 'pending', status],
      ['reopened', actors.editor.id, status, 'pending'],
      ['deleted', actors.editor.id, 'pending', null],
    ])
    for (const event of events) {
      expect(event.submissionId).toBe(id)
      expect(Number.isFinite(Date.parse(event.createdAt))).toBe(true)
    }
    expect(JSON.stringify(events)).not.toContain(run)
    expect(JSON.stringify(events)).not.toContain('@test.local')
  },
)

it('rolls back the native status change if writing its audit event fails', async () => {
  const doc = await submit(actors.editor)
  const hooks = payload.collections['moderation-events'].config.hooks.beforeChange
  const fail = vi.fn(() => {
    throw new Error('Injected audit failure')
  })
  hooks.push(fail)
  try {
    await expect(update(doc.id, { status: 'approved' })).rejects.toThrow()
    expect(fail).toHaveBeenCalledOnce()
  } finally {
    hooks.splice(hooks.indexOf(fail), 1)
  }
  const saved = await payload.findByID({ collection: 'user-submissions', id: doc.id })
  expect(saved).toMatchObject({ status: 'pending', updatedAt: doc.updatedAt })
  expect((await history(doc.id)).map((event) => event.action)).toEqual(['submitted'])
})

it('accepts and logs exactly one concurrent decision for the same revision', async () => {
  const doc = await submit()
  const [approve, reject] = await Promise.all([
    decide(doc, 'approved', actors.editor),
    decide(doc, 'rejected', actors.admin),
  ])
  expect([approve.status, reject.status].sort()).toEqual([200, 409])
  for (const response of [approve, reject]) {
    expect(await response.json()).toEqual({ accepted: response.status === 200 })
  }
  const status = approve.status === 200 ? 'approved' : 'rejected'
  const actorId = approve.status === 200 ? actors.editor.id : actors.admin.id
  // A stale request arriving after the lock is released must also lose.
  const replay = await decide(doc, status === 'approved' ? 'rejected' : 'approved', actors.editor)
  expect(replay.status).toBe(409)
  const saved = await payload.findByID({ collection: 'user-submissions', id: doc.id })
  expect(saved.status).toBe(status)
  const events = await history(doc.id)
  expect(events).toHaveLength(2)
  expect(events[1]).toMatchObject({
    action: status,
    actorId,
    previousStatus: 'pending',
    nextStatus: status,
  })
})

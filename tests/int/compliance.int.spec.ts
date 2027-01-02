// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { getPayload } from 'payload'
import config from '@/payload.config'
import { expect, it, vi } from 'vitest'
import type { User } from '@/payload-types'
import { fixture, historicalFixture } from '../fixtures/compliance'
import { halfMonth } from '@/agents/complianceReport'

it('M3-T04 · reserved writer, private immutable logs and a single DB slot for concurrent runs', async () => {
  const payload = await getPayload({ config })
  const people: User[] = []
  const make = async (role: User['role']) => {
    const user = await payload.create({
      collection: 'users',
      data: { email: randomUUID() + '@test.local', password: randomUUID(), role },
    })
    people.push(user)
    return user
  }
  const ids: number[] = []
  try {
    const agent = await make('agent')
    const other = await make('agent')
    const editor = await make('editor')
    const admin = await make('admin')
    const reader = await make('viewer')
    const logs = fixture()
    const write = (user: User, report: object = logs) =>
      payload.create({
        collection: 'agent-runs',
        user,
        overrideAccess: false,
        data: {
          agentName: 'compliance',
          status: 'success',
          cost: 91,
          proposalsCreated: 100,
          logs: { ...report },
        },
      })
    vi.stubEnv('COMPLIANCE_AGENT_USER_ID', '')
    await expect(write(agent)).rejects.toThrow()
    vi.stubEnv('COMPLIANCE_AGENT_USER_ID', String(agent.id))
    await expect(write(other)).rejects.toThrow()
    await expect(write(editor)).rejects.toThrow()
    await expect(write(agent, historicalFixture())).rejects.toThrow()
    await expect(write(agent, { ...logs, body: 'private' })).rejects.toThrow()
    await expect(write(agent, { ...logs, dependencies: null, complete: false })).rejects.toThrow()
    await expect(write(agent, fixture('2001-01-01T00:00:00.000Z'))).rejects.toThrow()
    const attempts = await Promise.allSettled([write(agent), write(agent)])
    for (const result of attempts) if (result.status === 'fulfilled') ids.push(result.value.id)
    expect(ids).toHaveLength(1)
    const id = ids[0]
    const list = async (user: User) =>
      (
        await payload.find({
          collection: 'agent-runs',
          user,
          overrideAccess: false,
          where: { id: { equals: id } },
          depth: 0,
        })
      ).docs
    for (const user of [agent, editor]) {
      expect(await list(user)).toMatchObject([
        { id, logs, complianceWindow: halfMonth(logs.checkedAt), cost: 0, proposalsCreated: 0 },
      ])
    }
    for (const user of [reader, other]) expect(await list(user)).toEqual([])
    for (const user of [editor, agent, other]) {
      await expect(
        payload.update({
          collection: 'agent-runs',
          id,
          user,
          overrideAccess: false,
          data: { agentName: 'researcher' },
        }),
      ).rejects.toThrow()
    }
    for (const user of [agent, editor, admin])
      await expect(
        payload.delete({ collection: 'agent-runs', id, user, overrideAccess: false }),
      ).rejects.toThrow()
  } finally {
    vi.unstubAllEnvs()
    for (const id of ids) await payload.delete({ collection: 'agent-runs', id })
    for (const user of people) await payload.delete({ collection: 'users', id: user.id })
    await payload.db.destroy?.()
  }
}, 120_000)

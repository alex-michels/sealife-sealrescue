import { randomBytes } from 'node:crypto'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, expect, it } from 'vitest'
import config from '../../src/payload.config'
import { dayNumberUTC } from '../../src/content/factOfDay'
import { currentStreak, forgetStreak, recordDay } from '../../src/daily/streak'

let payload: Payload
const id = randomBytes(24).toString('hex')

beforeAll(async () => {
  payload = await getPayload({ config })
}, 120_000)

afterAll(async () => {
  if (payload) await forgetStreak(payload, id)
}, 30_000)

it('M1-T24 · holds one private counter through concurrent requests, gaps and removal', async () => {
  const day = dayNumberUTC()
  expect(await currentStreak(payload, id, day)).toBeNull()
  const starts = await Promise.all(
    Array.from({ length: 5 }, () => recordDay(payload, id, day - 1, true)),
  )
  expect(starts.filter(Boolean)).toHaveLength(1)
  expect(await currentStreak(payload, id, day)).toEqual({ days: 1, today: false })
  const updates = await Promise.all(
    Array.from({ length: 5 }, () => recordDay(payload, id, day, false)),
  )
  expect(updates.filter(Boolean)).toHaveLength(1)
  expect(await recordDay(payload, id, day - 1, false)).toBe(false)
  expect(await currentStreak(payload, id, day)).toEqual({ days: 2, today: true })
  expect(await currentStreak(payload, id, day + 2)).toEqual({ days: 0, today: false })
  expect(await recordDay(payload, id, day + 2, false)).toBe(true)
  expect(await currentStreak(payload, id, day + 2)).toEqual({ days: 1, today: true })
  await forgetStreak(payload, id)
  expect(await recordDay(payload, id, day + 2, false)).toBe(false)
  expect(await currentStreak(payload, id, day + 2)).toBeNull()
}, 30_000)

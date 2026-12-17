import { createHash, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { ResearcherLedger } from '@/agents/researcherLedger'

const digest = (name: string) => createHash('sha256').update(name).digest('hex')
const job = (name: string, reserveMicros: number, dailyLimitMicros = 100) => ({
  key: digest(name),
  reserveMicros,
  dailyLimitMicros,
})

let admin: Client
let uri: string
let migration: string

beforeAll(async () => {
  const testURI = process.env.DATABASE_URI_TEST
  if (!testURI) throw new Error('M2-T10 requires an isolated DATABASE_URI_TEST')
  uri = testURI
  migration = await readFile('docs/migrations/M2-T10-researcher-ledger.sql', 'utf8')
  admin = new Client({ connectionString: uri, connectionTimeoutMillis: 15_000 })
  await admin.connect()
})

afterAll(async () => {
  await admin?.end()
})

let first: ResearcherLedger
let second: ResearcherLedger
beforeEach(async () => {
  // Claim the name exclusively. Never migrate, clear or drop a pre-existing ledger.
  await admin.query('BEGIN')
  try {
    await admin.query('CREATE SCHEMA researcher_budget')
    await admin.query(migration)
    await admin.query('COMMIT')
  } catch (error) {
    await admin.query('ROLLBACK')
    throw error
  }
  first = new ResearcherLedger(uri)
  second = new ResearcherLedger(uri)
  return async () => {
    await Promise.all([first.close(), second.close()])
    await admin.query('DROP SCHEMA researcher_budget CASCADE')
  }
}, 30_000)

it('allows exactly one concurrent launch per UTC day and key, even after settlement', async () => {
  const input = job('same', 20)
  const results = await Promise.allSettled([first.reserve(input), second.reserve(input)])
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  expect(results.find((r) => r.status === 'rejected')).toMatchObject({
    reason: { code: 'researcher_duplicate_job' },
  })
  const { rows } = await admin.query(
    "SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day",
  )
  const hold = { key: input.key, day: rows[0].day as string }
  expect(results.find((r) => r.status === 'fulfilled')).toMatchObject({ value: hold })
  await first.settle(hold, 0)
  await second.settle(hold, 0)
  await expect(first.settle(hold, 1)).rejects.toThrow('researcher_invalid_settlement')
  await expect(second.reserve(input)).rejects.toThrow('researcher_duplicate_job')
  await first.reserve(job('full', 100))
}, 30_000)

it('serializes competing jobs and keeps unknown costs reserved across restarts', async () => {
  const results = await Promise.allSettled([
    first.reserve(job('a', 60)),
    second.reserve(job('b', 60)),
  ])
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  expect(results.find((r) => r.status === 'rejected')).toMatchObject({
    reason: { code: 'researcher_budget_exhausted' },
  })
  // Re-applying the migration must preserve both the unresolved hold and the cap.
  await admin.query(migration)
  const restarted = new ResearcherLedger(uri)
  try {
    await expect(restarted.reserve(job('raise', 41, 500))).rejects.toThrow(
      'researcher_budget_exhausted',
    )
    await restarted.reserve(job('fits', 40))
  } finally {
    await restarted.close()
  }
}, 30_000)

it('charges exact integer costs and keeps a lowered cap for the rest of the day', async () => {
  const max = Number.MAX_SAFE_INTEGER
  const hold = await first.reserve(job('large', max, max))
  await second.settle(hold, max - 3)
  await first.reserve(job('last', 2, max - 1))
  await expect(second.reserve(job('extra', 1, max))).rejects.toThrow('researcher_budget_exhausted')
}, 30_000)

it('persists an overrun before reporting it and refuses new jobs despite spare budget', async () => {
  const hold = await first.reserve(job('over', 10))
  await expect(first.settle(hold, 11)).rejects.toThrow('researcher_budget_overrun')
  await expect(second.settle(hold, 11)).rejects.toThrow('researcher_budget_overrun')
  await expect(second.settle(hold, 0)).rejects.toThrow('researcher_invalid_settlement')
  const { rows } = await admin.query('SELECT actual_micros::text FROM researcher_budget.jobs')
  expect(rows).toEqual([{ actual_micros: '11' }])
  await expect(second.reserve(job('blocked', 1))).rejects.toThrow('researcher_budget_exhausted')
}, 30_000)

it('settles a delayed result against the original day without blocking the new day', async () => {
  const input = job('daily', 5)
  await admin.query("INSERT INTO researcher_budget.days VALUES (DATE '2000-01-01', 10)")
  await admin.query(
    "INSERT INTO researcher_budget.jobs (day, job_key, reserved_micros) VALUES (DATE '2000-01-01', $1, 5)",
    [input.key],
  )
  const today = await first.reserve(input)
  await expect(second.settle({ day: '2000-01-01', key: input.key }, 7)).rejects.toThrow(
    'researcher_budget_overrun',
  )
  await first.settle(today, 5)
  await second.reserve(job('new', 95))
}, 30_000)

it('rejects invalid input and never releases a hold on invalid or unknown settlement', async () => {
  expect(() => new ResearcherLedger('')).toThrow('researcher_ledger_configuration')
  for (const change of [
    { key: 'raw job data' },
    { reserveMicros: 0 },
    { reserveMicros: 0.1 },
    { dailyLimitMicros: Number.MAX_SAFE_INTEGER + 1 },
  ]) {
    await expect(first.reserve({ ...job('input', 1), ...change })).rejects.toThrow(
      'researcher_invalid_reservation',
    )
  }
  const hold = await first.reserve(job('unresolved', 100))
  await expect(first.settle(hold, -1)).rejects.toThrow('researcher_invalid_settlement')
  await expect(first.settle(hold, 0.1)).rejects.toThrow('researcher_invalid_settlement')
  await expect(first.settle({ ...hold, key: digest('unknown') }, 1)).rejects.toThrow(
    'researcher_invalid_settlement',
  )
  await expect(second.reserve(job('later', 1))).rejects.toThrow('researcher_budget_exhausted')
}, 30_000)

it('fails closed without leaking database errors if the ledger is unavailable', async () => {
  await admin.query(
    'ALTER FUNCTION researcher_budget.reserve(text, bigint, bigint) RENAME TO offline',
  )
  await expect(first.reserve(job('failed', 1))).rejects.toThrow(/^researcher_ledger_unavailable$/)
  await expect(first.reserve(job('later', 1))).rejects.toThrow(/^researcher_ledger_unavailable$/)
  expect((await admin.query('SELECT job_key FROM researcher_budget.jobs')).rows).toEqual([])
}, 30_000)

it('lets a restricted role call only the granted functions, without direct table access', async () => {
  const role = 'ledger_test_' + randomUUID().replaceAll('-', '')
  await admin.query('BEGIN')
  try {
    await admin.query(`CREATE ROLE ${role} NOLOGIN`)
    await admin.query(`GRANT USAGE ON SCHEMA researcher_budget TO ${role}`)
    const privileges = await admin.query(
      `SELECT has_function_privilege($1::name, 'researcher_budget.reserve(text,bigint,bigint)', 'EXECUTE') AS reserve,
              has_function_privilege($1::name, 'researcher_budget.settle(date,text,bigint)', 'EXECUTE') AS settle`,
      [role],
    )
    expect(privileges.rows).toEqual([{ reserve: false, settle: false }])
    await admin.query(`GRANT EXECUTE ON FUNCTION researcher_budget.reserve(text, bigint, bigint),
      researcher_budget.settle(date, text, bigint) TO ${role}`)
    await admin.query(`SET LOCAL ROLE ${role}`)
    const key = digest('limited')
    const { rows } = await admin.query('SELECT researcher_budget.reserve($1, 10, 5) AS day', [key])
    const result = await admin.query('SELECT researcher_budget.settle($1, $2, 4) AS result', [
      rows[0].day,
      key,
    ])
    expect(result.rows).toEqual([{ result: 'settled' }])
    await expect(admin.query('SELECT * FROM researcher_budget.jobs')).rejects.toMatchObject({
      code: '42501',
    })
  } finally {
    // The test role, its grants and job disappear together.
    await admin.query('ROLLBACK')
  }
}, 30_000)

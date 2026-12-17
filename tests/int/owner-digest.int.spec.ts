import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { getPayload } from 'payload'
import { expect, it } from 'vitest'
import config from '@/payload.config'

// Exercise the actual view and functions. Everything is rolled back, including DDL.
const uri = process.env.DATABASE_URI_TEST
const testDb = uri && URL.parse(uri)
const isolated =
  testDb &&
  ['localhost', '127.0.0.1', '[::1]'].includes(testDb.hostname) &&
  /^\/[a-z0-9_]+_test$/.test(testDb.pathname) &&
  !testDb.search &&
  !testDb.hash
it.skipIf(!isolated)(
  'M3-T05 · aggregates UTC boundaries and claims a date only once',
  async () => {
    const payload = await getPayload({ config })
    const client = new Client({ connectionString: uri })
    await client.connect()
    try {
      await client.query('BEGIN')
      await client.query("SET LOCAL TIME ZONE 'Pacific/Auckland'")
      await client.query(await readFile('docs/migrations/M3-T05-owner-digest.sql', 'utf8'))
      const summary = async () =>
        (
          await client.query<{ summary: Record<string, number | string> }>(
            'SELECT summary FROM owner_digest.previous_day',
          )
        ).rows[0].summary
      const before = await summary()
      expect(before.state).toBe('new')
      await client.query(`
      WITH boundary AS (SELECT date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS midnight)
      INSERT INTO agent_runs (agent_name,status,cost,created_at)
      SELECT 'researcher', 'success', 0.000123, midnight - interval '24 hours' FROM boundary
    `)
      await client.query(`
      INSERT INTO agent_runs (agent_name,status,cost,created_at) VALUES
        ('researcher','failed', NULL, (date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') - interval '1 second'),
        ('researcher','success',10, date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')
    `)
      const after = await summary()
      expect(after.runs).toBe(Number(before.runs) + 2)
      expect(after.failed).toBe(Number(before.failed) + 1)
      expect(after.unknownCosts).toBe(Number(before.unknownCosts) + 1)
      expect(after.micros).toBe(Number(before.micros) + 123)
      const claim = async () =>
        (
          await client.query<{ won: boolean }>('SELECT owner_digest.claim($1::date) AS won', [
            after.day,
          ])
        ).rows[0].won
      expect(await claim()).toBe(true)
      expect(await claim()).toBe(false)
      expect((await summary()).state).toBe('pending')
      await client.query('SELECT owner_digest.confirm($1::date)', [after.day])
      expect((await summary()).state).toBe('sent')
      expect(await claim()).toBe(false)
    } finally {
      await client.query('ROLLBACK')
      await client.end()
      await payload.db.destroy?.()
    }
  },
  120_000,
)

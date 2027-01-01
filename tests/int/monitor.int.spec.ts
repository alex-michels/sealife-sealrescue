import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { getPayload } from 'payload'
import { expect, it } from 'vitest'
import config from '@/payload.config'

// Exercise the read-only queue view. Everything is rolled back, including DDL.
const uri = process.env.DATABASE_URI_TEST
const testDb = uri && URL.parse(uri)
const isolated =
  testDb &&
  ['localhost', '127.0.0.1', '[::1]'].includes(testDb.hostname) &&
  /^\/[a-z0-9_]+_test$/.test(testDb.pathname) &&
  !testDb.search &&
  !testDb.hash
it.skipIf(!isolated)(
  'M4-T07 · only aggregate queue counts are visible, with UTC-independent incident windows',
  async () => {
    const payload = await getPayload({ config })
    const client = new Client({ connectionString: uri })
    await client.connect()
    try {
      await client.query('BEGIN')
      await client.query("SET LOCAL TIME ZONE 'America/Toronto'")
      const ddl = await readFile('docs/migrations/M4-T07-operations.sql', 'utf8')
      await client.query(ddl)
      await client.query(ddl)
      const read = async () =>
        (
          await client.query<{ snapshot: Record<string, number> }>(
            'SELECT snapshot FROM sealife_monitor.health',
          )
        ).rows[0].snapshot
      const before = await read()
      expect(Object.keys(before).sort()).toEqual([
        'failed',
        'overdue',
        'reports',
        'running',
        'stuck',
        'waiting',
      ])
      await client.query(`
          INSERT INTO public.agent_runs (agent_name,status,created_at,updated_at)
          VALUES ('researcher','running', now()-interval '2 hours', now()),
                 ('researcher','running', now(), now()),
                 ('researcher','failed', now(), now()),
                 ('researcher','failed', now()-interval '2 hours', now()-interval '2 hours');
          INSERT INTO public.agent_proposals (status,proposal_type,summary,created_at)
          VALUES ('pending','center_update','fixture only', now()-interval '3 days'),
                 ('pending','center_update','fixture only', now());
          INSERT INTO public.user_submissions (submission_type,status,content,created_at)
          VALUES ('report','pending','"test"', now()-interval '30 hours'),
                 ('report','pending','"test"', now());
       `)
      const after = await read()
      expect(after).toEqual({
        running: before.running + 2,
        stuck: before.stuck + 1,
        failed: before.failed + 1,
        waiting: before.waiting + 2,
        overdue: before.overdue + 1,
        reports: before.reports + 1,
      })
      const grants = await client.query(
        "SELECT grantee FROM information_schema.role_table_grants WHERE table_schema='sealife_monitor' AND grantee='PUBLIC'",
      )
      expect(grants.rowCount).toBe(0)
    } finally {
      await client.query('ROLLBACK')
      await client.end()
      await payload.db.destroy?.()
    }
  },
  120_000,
)

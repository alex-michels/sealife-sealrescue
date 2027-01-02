// @vitest-environment node
import { readFileSync } from 'node:fs'
import { Pool } from 'pg'
import { expect, it } from 'vitest'

it('EU-10 · retention preview counts cases, excludes live history and never mutates submissions', async () => {
  const connectionString = process.env.DATABASE_URI_TEST
  if (!connectionString || !new URL(connectionString).pathname.endsWith('_test'))
    throw Error('Isolated test database required')
  const pool = new Pool({ connectionString, max: 1 })
  const db = await pool.connect()
  const query = readFileSync('scripts/moderation-retention.sql', 'utf8')
  try {
    await db.query('BEGIN')
    await db.query(`CREATE TEMP TABLE user_submissions(id int,status text,created_at timestamptz,updated_at timestamptz) ON COMMIT DROP;
   CREATE TEMP TABLE moderation_events(submission_id int,created_at timestamptz) ON COMMIT DROP;
   INSERT INTO user_submissions VALUES
     (1,'pending',now()-interval '31 days',now()),(2,'approved',now()-interval '31 days',now()),
     (3,'rejected',now()-interval '31 days',now()-interval '31 days'),(4,'pending',now(),now());
   INSERT INTO moderation_events VALUES
     (3,now()-interval '150 days'),(5,now()-interval '150 days'),(5,now()),
     (6,now()-interval '100 days'),(6,now()-interval '99 days');
   SET LOCAL moderation.review_days='30';
   SET LOCAL moderation.history_days='90';`)
    for (let i = 0; i < 2; i++)
      expect((await db.query(query)).rows).toEqual([
        { pending_to_escalate: '1', closed_to_review: '1', history_to_review: '1' },
      ])
    await db.query("SET LOCAL moderation.review_days='0'")
    expect((await db.query(query)).rowCount).toBe(0)
    expect((await db.query('SELECT count(*) FROM user_submissions')).rows[0].count).toBe('4')
  } finally {
    await db.query('ROLLBACK')
    db.release()
    await pool.end()
  }
})

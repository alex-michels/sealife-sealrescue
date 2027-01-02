// @vitest-environment node
import { readFileSync } from 'node:fs'
import { Pool } from 'pg'
import { expect, it } from 'vitest'

import { currentSeason } from '@/endpoints/leaderboard'

const query = readFileSync('scripts/hunter-score-bands.sql', 'utf8')

it('SH-08 · a single week of best viable Seal Hunter scores, with small group suppression and rounded counts', async () => {
  const connectionString = process.env.DATABASE_URI_TEST
  if (!connectionString || !new URL(connectionString).pathname.endsWith('_test'))
    throw Error('Isolated test database required')
  const pool = new Pool({ connectionString, max: 1 })
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    await db.query(`
      CREATE TEMP TABLE games(id int,slug text) ON COMMIT DROP;
      CREATE TEMP TABLE game_scores(game_id int, player_key text, season text,
        duration_ms numeric, score numeric) ON COMMIT DROP;
      INSERT INTO games VALUES (1,'seal-the-hunter'),(2,'seal-run');
    `)
    const {
      rows: [{ instant }],
    } = await db.query<{ instant: Date }>('SELECT transaction_timestamp() AS instant')
    const season = currentSeason(new Date(instant.getTime() - 1_800_000))
    const sample = async () => (await db.query(query)).rows
    expect(await sample()).toEqual([])
    await db.query(
      `
      INSERT INTO game_scores
      SELECT 1, 'private-key-' || i, $1, 60000,
        CASE WHEN i<=80 THEN 0 WHEN i<=90 THEN 188 ELSE 37 END
      FROM generate_series(1,99) i
    `,
      [season],
    )
    await db.query(
      `INSERT INTO game_scores VALUES
      (1,'private-key-1',$1,60000,9),
      (1,'private-key-81',$1,60000,1),
      (2,'foreign',$1,60000,15),
      (1,'stale','1999-W52',60000,30),
      (1,'fraction',$1,60000,12.5),
      (1,'negative',$1,60000,-1),
      (1,'over',$1,60000,189),
      (1,'invalid-round',$1,59999,10),
      (1,' ',$1,60000,14),
      (1,NULL,$1,60000,12)`,
      [season],
    )
    expect(await sample()).toEqual([])
    await db.query(`INSERT INTO game_scores VALUES(1,'final',$1,60000,2)`, [season])
    const expected = [
      { season, score_from: 0, score_to: 9, players_at_least: '80' },
      { season, score_from: 180, score_to: 188, players_at_least: '10' },
    ]
    expect(await sample()).toEqual(expected)
    await db.query(`INSERT INTO game_scores VALUES (1,'next',$1,60000,39)`, [season])
    const complete = [
      expected[0],
      { season, score_from: 30, score_to: 39, players_at_least: '10' },
      expected[1],
    ]
    for (let i = 0; i < 2; i++) expect(await sample()).toEqual(complete)
    const at = (utc: string) => query.replace('transaction_timestamp()', `timestamptz '${utc}Z'`)
    await db.query("UPDATE game_scores SET season='2026-W53' WHERE season=$1", [season])
    expect((await db.query(at('2027-01-04 00:29:59'))).rows).toEqual(
      complete.map((row) => ({ ...row, season: '2026-W53' })),
    )
    expect((await db.query(at('2027-01-04 00:30:00'))).rows).toEqual([])
  } finally {
    await db.query('ROLLBACK')
    db.release()
    await pool.end()
  }
})

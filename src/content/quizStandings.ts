import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { aliasFor, type JudgedRound, type QuizScope } from './quizRound'

export type QuizRow = { rank: number; alias: string; score: number; mine: boolean }

export async function readStandings(payload: Payload, scope: QuizScope, key?: string) {
  const { rows } = await payload.db.drizzle.execute(sql`
    WITH ordered AS (
      SELECT player_key, score, rank() OVER (ORDER BY score DESC) AS place,
        row_number() OVER (ORDER BY score DESC, updated_at, id) AS position
      FROM quiz_scores
      WHERE board = ${scope.board} AND expires_at > now()
    )
    SELECT * FROM ordered
    WHERE position <= 10 OR player_key = ${key ?? ''}
    ORDER BY position
  `)
  const entries = rows.map((row): QuizRow => ({
    rank: Number(row.place),
    alias: aliasFor(String(row.player_key), scope.locale),
    score: Number(row.score),
    mine: row.player_key === key,
  }))
  return { top: entries.slice(0, 10), mine: entries.find((row) => row.mine) ?? null }
}

// Verify the published revision under lock, spend the ticket and update the best
// result in one statement. Neither concurrent submissions nor retries can reduce a score.
export async function recordScore(
  payload: Payload,
  scope: QuizScope,
  key: string,
  attempt: JudgedRound,
) {
  const { rows } = await payload.db.drizzle.execute(sql`
    WITH eligible AS (
      SELECT q.id FROM quizzes q
        JOIN quizzes_locales l ON q.id = l._parent_id AND l._locale = ${scope.locale}
      WHERE q.id = ${scope.quizId} AND q._status = 'published'
        AND q.updated_at = ${scope.revision}::timestamptz AND q.slug = ${scope.slug}
        AND l.title IS NOT NULL AND btrim(l.title) <> ''
        AND ${attempt.expiresAt}::timestamptz > now()
      FOR SHARE OF q, l
    ), spent AS (
      INSERT INTO quiz_rounds (nonce, expires_at)
      SELECT ${attempt.nonce}, ${attempt.expiresAt}::timestamptz FROM eligible
      ON CONFLICT (nonce) DO NOTHING RETURNING id
    ), best AS (
      INSERT INTO quiz_scores (board, quiz_id, player_key, score, expires_at)
      SELECT ${scope.board}, ${scope.quizId}::numeric, ${key}, ${attempt.score}::numeric,
        ${scope.endsAt}::timestamptz FROM spent
      ON CONFLICT (board, player_key) DO UPDATE
        SET score = excluded.score, updated_at = now()
        WHERE quiz_scores.score < excluded.score
    ), expired_rounds AS (
      DELETE FROM quiz_rounds WHERE expires_at <= now()
    ), expired_scores AS (
      DELETE FROM quiz_scores WHERE expires_at <= now()
    )
    SELECT id FROM spent
  `)
  return rows.length === 1
}

export async function removeScore(payload: Payload, scope: QuizScope, key: string) {
  await payload.db.drizzle.execute(sql`
    DELETE FROM quiz_scores WHERE board = ${scope.board} AND player_key = ${key}
  `)
}

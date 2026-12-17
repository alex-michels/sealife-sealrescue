import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { dailyKey } from './identity'

export async function currentStreak(payload: Payload, id: string, day: number) {
  const { rows } = await payload.db.drizzle.execute(sql`
    SELECT days, last_day FROM daily_streaks WHERE visitor = ${dailyKey(id)}
  `)
  if (!rows.length) return null
  const previous = Number(rows[0].last_day)
  return { days: previous >= day - 1 ? Number(rows[0].days) : 0, today: previous === day }
}

export async function forgetStreak(payload: Payload, id: string) {
  await payload.db.drizzle.execute(sql`DELETE FROM daily_streaks WHERE visitor = ${dailyKey(id)}`)
}

/** The unique key and conditional update serialize retries, two tabs and two languages.
 * Repeat requests on the same UTC day never advance the counter or postpone expiry.
 * An existing cookie can only update a current record, never resurrect a deleted one.
 */
export async function recordDay(payload: Payload, id: string, day: number, start: boolean) {
  const key = dailyKey(id)
  const write = start
    ? sql`INSERT INTO daily_streaks (visitor, last_day, days)
          VALUES (${key}, ${day}, 1)
          ON CONFLICT (visitor) DO NOTHING`
    : sql`UPDATE daily_streaks SET
            days = CASE WHEN last_day = ${day - 1} THEN days + 1 ELSE 1 END,
            last_day = ${day}, updated_at = now()
          WHERE visitor = ${key} AND last_day < ${day}`
  const { rows } = await payload.db.drizzle.execute(sql`
    WITH expired AS (
      DELETE FROM daily_streaks WHERE last_day < ${day - 2} AND visitor <> ${key}
    )
    ${write} RETURNING days
  `)
  return rows.length > 0
}

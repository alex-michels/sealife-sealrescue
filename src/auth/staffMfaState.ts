import { Pool } from 'pg'
import { challenge, type ChallengeState, keyVersion } from './staffMfa'

let statePool: Pool | undefined

// Payload rolls back a failed login. Keep failed attempts and consumed codes in a
// separate transaction, without waiting for another connection from its own pool.
function db() {
  if (!process.env.DATABASE_URI) throw new Error('Missing database connection')
  if (!statePool) {
    statePool = new Pool({
      connectionString: process.env.DATABASE_URI,
      application_name: 'staff-mfa',
      allowExitOnIdle: true,
      max: 2,
      connectionTimeoutMillis: 4000,
      statement_timeout: 4000,
      idleTimeoutMillis: 10000,
    })
    statePool.on('error', () => console.error('M0-T15 staff authentication storage unavailable'))
  }
  return statePool
}

export async function consumeCode(id: number, secret: string, code: unknown, sid: string) {
  const client = await db().connect()
  let broken = false
  try {
    await client.query('BEGIN')
    await client.query(
      'INSERT INTO staff_auth.second_factor (user_id, key_version) VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING',
      [id, keyVersion(secret)],
    )
    const { rows } = await client.query<ChallengeState>(
      'SELECT key_version, last_step, sessions, failures, failed_at FROM staff_auth.second_factor WHERE user_id = $1 FOR UPDATE',
      [id],
    )
    const { accepted, state } = challenge(rows[0], secret, code, sid, Date.now())
    await client.query(
      'UPDATE staff_auth.second_factor SET key_version=$2, last_step=$3, sessions=$4, failures=$5, failed_at=$6 WHERE user_id=$1',
      [id, state.key_version, state.last_step, state.sessions, state.failures, state.failed_at],
    )
    await client.query('COMMIT')
    return accepted
  } catch {
    try {
      await client.query('ROLLBACK')
    } catch {
      broken = true
    }
    return false
  } finally {
    client.release(broken)
  }
}

export async function enrolledSession(id: number, secret: string, sid: string) {
  const result = await db().query(
    'SELECT 1 FROM staff_auth.second_factor WHERE user_id=$1 AND key_version=$2 AND $3 = ANY(sessions)',
    [id, keyVersion(secret), sid],
  )
  return result.rowCount === 1
}

import 'dotenv/config'
import { Pool } from 'pg'
import { z } from 'zod'
import { DigestFailure, runOwnerDigest } from '../src/agents/ownerDigest'

async function run() {
  const uri = z
    .string()
    .regex(/^postgres(?:ql)?:\/\/\S+$/)
    .parse(process.env.DIGEST_DATABASE_URI)
  const pool = new Pool({
    connectionString: uri,
    max: 1,
    connectionTimeoutMillis: 10_000,
    statement_timeout: 15_000,
  })
  let healthy = true
  pool.on('error', () => {
    healthy = false
  })
  async function read(sql: string, values: string[] = []) {
    if (!healthy) throw new Error()
    const { rows } = await pool.query<{ result: unknown }>(sql, values)
    return rows[0]?.result
  }
  try {
    const store = {
      summary: () => read('SELECT summary AS result FROM owner_digest.previous_day'),
      claim: async (day: string) =>
        (await read('SELECT owner_digest.claim($1::date) AS result', [day])) === true,
      confirm: async (day: string) =>
        (await read('SELECT owner_digest.confirm($1::date) AS result', [day])) === true,
    }
    return await runOwnerDigest(store, process.argv.slice(2), process.env, fetch)
  } finally {
    await pool.end()
  }
}

try {
  process.stdout.write((await run()) + '\n')
} catch (error) {
  const stage = error instanceof DigestFailure ? error.stage : 'configuration'
  process.stderr.write(`Digest failed (${stage}). Check delivery state before retrying.\n`)
  process.exitCode = 1
}

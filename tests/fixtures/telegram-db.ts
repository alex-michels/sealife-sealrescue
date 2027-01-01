import { readFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { Client } from 'pg'
const uri = process.env.DATABASE_URI_TEST
const testDb = uri && URL.parse(uri)
export const isolated =
  testDb &&
  ['localhost', '127.0.0.1', '[::1]'].includes(testDb.hostname) &&
  /^\/[a-z0-9_]+_test$/.test(testDb.pathname) &&
  !testDb.search &&
  !testDb.hash

export async function local(run: (client: Client, key: string) => Promise<void>) {
  const client = new Client({ connectionString: uri })
  await client.connect()
  try {
    await client.query('BEGIN')
    const script = await readFile('docs/migrations/M4-T01-stars.sql', 'utf8')
    await client.query(script)
    await client.query(script)
    await run(client, randomBytes(32).toString('base64url'))
  } finally {
    await client.query('ROLLBACK')
    await client.end()
  }
}

import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { promisify } from 'node:util'
import { setTimeout as wait } from 'node:timers/promises'
import { z } from 'zod'
import { locales } from '../src/i18n/config'
import { siteIds } from '../src/site/config'
import { indexName } from '../src/search/client'

const run = promisify(execFile)
const image =
  'getmeili/meilisearch:v1.60.2@sha256:b157ba34b1b66bd0a9bfe88a67b50bcd75048a33eea23d5b3a421b42de9fcc64'
const master = randomBytes(32).toString('hex')
const sites = siteIds.flatMap((site) => locales.map((locale) => indexName({ site, locale })))
const testDB = URL.parse(process.env.DATABASE_URI_TEST ?? '')
const env = process.env
if (
  !testDB ||
  !['localhost', '127.0.0.1'].includes(testDB.hostname) ||
  !/^\/sealife(?:_[a-z0-9]+)?_test$/.test(testDB.pathname) ||
  env.DATABASE_URI !== env.DATABASE_URI_TEST ||
  env.SEARCH_PORT ||
  env.SEARCH_QUERY_KEY ||
  env.SEARCH_INDEX_KEY
) {
  throw Error('Use an isolated local test database and unset all search settings')
}

async function child(args: string[], values: Record<string, string>) {
  try {
    const out = await run(process.execPath, args, { env: { ...env, ...values }, timeout: 240000 })
    process.stdout.write(out.stdout)
  } catch (error) {
    if (error && typeof error === 'object') {
      if ('stdout' in error) process.stderr.write(String(error.stdout))
      if ('stderr' in error) process.stderr.write(String(error.stderr))
    }
    throw Error('Site search test command failed')
  }
}

async function check(id: string) {
  const ports = await run('docker', ['port', id, '7700/tcp'])
  const port = z
    .string()
    .regex(/^127\.0\.0\.1:\d{4,5}$/)
    .parse(ports.stdout.trim())
    .split(':')[1]
  const origin = 'http://127.0.0.1:' + port
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(origin + '/health', { signal: AbortSignal.timeout(1000) })).ok) break
    } catch {}
    await wait(250)
  }
  async function issue(actions: string[], indexes: string[]) {
    const issued = await fetch(origin + '/keys', {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + master, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        actions,
        indexes,
        expiresAt: new Date(Date.now() + 900000).toISOString(),
      }),
    })
    if (!issued.ok) throw Error('Local test service rejected scoped key settings')
    return z.object({ key: z.string().min(20) }).parse(await issued.json()).key
  }
  const write = await issue(
    [
      'indexes.get',
      'indexes.create',
      'indexes.delete',
      'indexes.swap',
      'settings.update',
      'documents.get',
      'documents.add',
      'tasks.get',
    ],
    [...sites, ...sites.map((key) => key + '_stage_*')],
  )
  const read = await issue(['search'], sites)
  const build = () =>
    child(['node_modules/tsx/dist/cli.mjs', 'scripts/rebuild-search.mts', '--apply'], {
      SEARCH_PORT: port,
      SEARCH_INDEX_KEY: write,
      NODE_ENV: 'production',
    })
  await build()
  await build()
  const forbidden = await fetch(origin + '/indexes/' + sites[0], {
    headers: { Authorization: 'Bearer ' + read },
  })
  if (forbidden.status !== 403)
    throw Error('Search-only key should not have index management rights')
  const response = await fetch(origin + '/indexes/sl_public_v1_sealrescue_ru/search', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + read, 'Content-Type': 'application/json' },
    body: JSON.stringify({ q: 'Центры' }),
  })
  if (
    !response.ok ||
    !z
      .object({ hits: z.array(z.strictObject({ id: z.string() })).min(1) })
      .safeParse(await response.json()).success
  )
    throw Error('Unexpected public projection')
  if (!process.argv.includes('--index-only')) {
    await child(
      ['node_modules/@playwright/test/cli.js', 'test', '--config', 'playwright.search.config.ts'],
      { SEARCH_PORT: port, SEARCH_QUERY_KEY: read, CI: 'true' },
    )
  }
}
async function main() {
  const container = await run(
    'docker',
    [
      'run',
      '--rm',
      '--detach',
      '--env',
      'MEILI_MASTER_KEY',
      '--env',
      'MEILI_ENV=production',
      '--env',
      'MEILI_NO_ANALYTICS=true',
      '--env',
      'MEILI_LOG_LEVEL=WARN',
      '--publish',
      '127.0.0.1::7700',
      image,
    ],
    { env: { ...env, MEILI_MASTER_KEY: master } },
  )
  const id = z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .parse(container.stdout.trim())
  try {
    await check(id)
  } finally {
    await run('docker', ['stop', '--timeout', '10', id])
  }
}

main().catch((error) => {
  const allowed = [
    'Local test service rejected scoped key settings',
    'Site search test command failed',
    'Unexpected public projection',
    'Search-only key should not have index management rights',
  ]
  console.error(
    error instanceof Error && allowed.includes(error.message)
      ? error.message
      : 'Local search smoke test failed',
  )
  process.exitCode = 1
})

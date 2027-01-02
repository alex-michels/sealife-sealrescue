import { isAbsolute } from 'node:path'
import { Client } from 'pg'
import { z } from 'zod'
import { collectHealth, notifyOwner } from '../src/agents/monitor'
import { withLedger } from '../src/agents/monitorState'
import { liveSites } from '../src/agents/monitorPages'
import { releaseReports } from '../src/agents/monitorReports'

async function readQueue() {
  const uri = z
    .string()
    .regex(/^postgres(?:ql)?:\/\/\S+$/)
    .parse(process.env.MONITOR_DATABASE_URI)
  const client = new Client({
    connectionString: uri,
    connectionTimeoutMillis: 8000,
    statement_timeout: 8000,
  })
  client.on('error', () => {
    /* A broken connection yields no usable measurement. */
  })
  try {
    await client.connect()
    await client.query('BEGIN READ ONLY')
    const response = await client.query<{ snapshot: unknown }>(
      'SELECT snapshot FROM sealife_monitor.health',
    )
    await client.query('ROLLBACK')
    return response.rows[0]?.snapshot
  } finally {
    await client.end()
  }
}
async function readRelease() {
  const dir = process.env.MONITOR_LIGHTHOUSE_DIR
  if (!dir || !isAbsolute(dir)) throw Error()
  return releaseReports(dir, process.env.MONITOR_RELEASE_SHA ?? '')
}
async function main() {
  const args = process.argv.slice(2)
  if (args.length === 0 || args.join(' ') === '--help') {
    console.log(
      'Use --release to check local CI results or --live for all checks. Add --send to --live only for reviewed private notifications.',
    )
    return
  }
  if (args.length === 1 && args[0] === '--release') {
    const release = await readRelease()
    console.log(JSON.stringify(release))
    if (release.ciFailed || release.failures !== 0) process.exitCode = 2
    return
  }
  const send = args.length === 2 && args[1] === '--send'
  if (args[0] !== '--live' || (!send && args.length !== 1)) throw Error()
  const env = process.env
  const health = await collectHealth({
    sites: liveSites,
    queues: readQueue,
    performance: readRelease,
  })
  console.log(JSON.stringify(health))
  if (send) {
    const result = await withLedger(env.MONITOR_STATE_DIR ?? '', (ledger) =>
      notifyOwner(health, ledger, env, fetch),
    )
    console.log(JSON.stringify({ delivery: result }))
  }
  if (health.alerts.length) process.exitCode = 2
}
try {
  await main()
} catch {
  console.error(
    'SysAdmin failed. Verify options, worker permissions and pending delivery before retrying.',
  )
  process.exitCode = 1
}

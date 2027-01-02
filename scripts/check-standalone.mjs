// M0-T02. Verify the assembled server with the systemd settings on a disposable DB.
// Playwright uses a dual-stack listener, which cannot catch a broken loopback rewrite.
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { smoke, targets } from './deploy-smoke.mjs'
import { layout, localGet } from './release.mjs'
import { secretLocation } from './runtime-settings.mjs'

const order = '--dns-result-order=ipv4first'
const check =
  'require("node:dns").lookup("localhost",(err,ip)=>process.exit(err||ip!=="127.0.0.1"?1:0))'
const sites = targets('https://sealife.info', 'https://sealrescue.info')

export function verifyUnit(unit, port) {
  const lines = unit.split(/\r?\n/).map((line) => line.trim())
  for (const setting of [
    'Environment=HOSTNAME=localhost',
    'Environment=PORT=' + port,
    `ExecStartPre=/usr/bin/node ${order} -e '${check}'`,
    `ExecStart=/usr/bin/node ${order} server.js`,
  ]) {
    const key = setting.startsWith('Environment=')
      ? setting.slice(0, setting.lastIndexOf('=') + 1)
      : setting.split('=')[0] + '='
    const entries = lines.filter((line) => line.startsWith(key))
    if (entries.length !== 1 || entries[0] !== setting)
      throw Error('Unexpected service setting ' + key)
  }
}

// The SOPS drop-in clears ExecStart, so validating only the base unit misses its Node flags.
export function verifyCredentialUnit(template, service) {
  const { active } = secretLocation(service)
  const settings = template
    .replaceAll('{{ release_service }}', service)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^(?:\[Service\]|Environment(?:File)?\s*=|ExecStart(?:Pre)?\s*=)/.test(line))
  const expected = [
    '[Service]',
    'EnvironmentFile=',
    'ExecStart=',
    'ExecStart=/usr/bin/node ' + order + ' --env-file=' + active + ' server.js',
  ]
  if (settings.length !== expected.length || settings.some((line, i) => line !== expected[i]))
    throw Error('Unexpected credential service launch settings')
}

async function probe(dir, target, bootstrap, envFile) {
  const { port, service } = layout(target)
  const unit = await readFile(new URL('../deploy/' + service + '.service', import.meta.url), 'utf8')
  verifyUnit(unit, port)
  execFileSync(process.execPath, [order, '-e', check], { timeout: 10000 })

  // Refuse to probe an existing process on a shared runner.
  const socket = createServer()
  socket.listen(port, '127.0.0.1')
  await once(socket, 'listening')
  await new Promise((resolve) => socket.close(resolve))

  const args = envFile ? [order, '--env-file=' + envFile, 'server.js'] : [order, 'server.js']
  const child = spawn(process.execPath, args, {
    cwd: dir,
    stdio: 'ignore',
    windowsHide: true,
    env: {
      HOSTNAME: 'localhost',
      PORT: String(port),
      NODE_ENV: 'production',
      NEXT_TELEMETRY_DISABLED: '1',
      DATABASE_URI: process.env.DATABASE_URI,
      PAYLOAD_SECRET: process.env.PAYLOAD_SECRET,
      ...(!envFile && { SERVER_URL: originFor(target) }),
    },
  })
  const closed = once(child, 'close')
  try {
    await Promise.race([
      closed.then(() => {
        throw Error('Standalone server exited before the checks completed')
      }),
      // Only the two CMS game pages can be absent on the empty test database.
      smoke(sites, bootstrap, {
        request: localGet(port),
        warn: () => console.log('CMS game page absent on the disposable database'),
      }),
    ])
    console.log(
      service + (envFile ? ' (SOPS)' : ' (base)') + ' passed both virtual hosts on IPv4 loopback',
    )
  } finally {
    child.kill()
    const timer = setTimeout(() => child.kill('SIGKILL'), 5000)
    try {
      await closed
    } finally {
      clearTimeout(timer)
    }
  }
}

function originFor(target) {
  return target === 'qa' ? 'http://127.0.0.1:3001' : sites[0].origin
}

async function checkProfiles(dir, target, bootstrap) {
  const template = await readFile(
    new URL('../infra/ansible/templates/40-sops.conf.j2', import.meta.url),
    'utf8',
  )
  verifyCredentialUnit(template, layout(target).service)
  await probe(dir, target, bootstrap)
  // Only a public origin goes in the synthetic settings file. Never read or copy server credentials.
  const temp = await mkdtemp(join(tmpdir(), 'sealife-service-'))
  const file = join(temp, 'runtime.env')
  try {
    await writeFile(file, 'SERVER_URL=' + originFor(target) + '\n', { flag: 'wx', mode: 0o600 })
    await probe(dir, target, bootstrap, file)
  } finally {
    await unlink(file).catch((error) => {
      if (error.code !== 'ENOENT') throw error
    })
    await rmdir(temp)
  }
}

if (import.meta.main) {
  const [dir, flag, ...rest] = process.argv.slice(2)
  if (rest.length || (flag !== undefined && flag !== '--require-games'))
    throw Error('Expected only the artifact directory and optional --require-games')
  const db = URL.parse(process.env.DATABASE_URI)
  if (
    !dir ||
    !db ||
    !['postgres:', 'postgresql:'].includes(db.protocol) ||
    !['localhost', '127.0.0.1'].includes(db.hostname) ||
    !['/sealife_test', '/sealife_browser_test'].includes(db.pathname) ||
    db.search ||
    db.hash ||
    !process.env.PAYLOAD_SECRET
  )
    throw Error('Expected the disposable local test database and build secret')
  for (const target of ['qa', 'production']) await checkProfiles(dir, target, flag === undefined)
}

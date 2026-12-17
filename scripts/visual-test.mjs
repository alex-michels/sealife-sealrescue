// QA-27. Only the Linux browser runs inside Docker. The test runner and
// standalone build use the host's checkout. No repository data or DB secrets in the image.
import { randomUUID } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { createConnection } from 'node:net'
import { resolve } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'

const image =
  'mcr.microsoft.com/playwright:v1.66.0-noble@sha256:34fd38488e4367bb217f88795119f8f07eb2822ee8684d7f24d3430945319bbe'
const route = '/' + randomUUID()
const docker = (...args) =>
  execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim()

const mounts = ['playwright', 'playwright-core'].flatMap((name) => [
  '--mount',
  `type=bind,source=${resolve('node_modules', name)},target=/opt/qa/node_modules/${name},readonly`,
])

function ready(port) {
  return new Promise((done) => {
    const socket = createConnection(port, '127.0.0.1')
    const finish = (ok) => {
      socket.destroy()
      done(ok)
    }
    socket.setTimeout(1000)
    socket.once('connect', () => finish(true))
    socket.once('timeout', () => finish(false))
    socket.once('error', () => finish(false))
  })
}

const container = docker(
  'run',
  '--detach',
  '--init',
  '--rm',
  '--platform',
  'linux/amd64',
  '--user',
  'pwuser',
  '--shm-size=512m',
  '--publish',
  '127.0.0.1::3001',
  ...mounts,
  image,
  'node',
  '/opt/qa/node_modules/playwright/cli.js',
  'run-server',
  '--host',
  '0.0.0.0',
  '--port',
  '3001',
  '--path',
  route,
)

try {
  const match = /^127\.0\.0\.1:(\d+)$/.exec(docker('port', container, '3001/tcp'))
  if (!match) throw new Error('Expected a loopback-only browser endpoint')
  const port = Number(match[1])
  for (let attempt = 0; ; attempt++) {
    if (docker('logs', container).includes('Listening on') && (await ready(port))) break
    if (attempt === 90) throw new Error('Browser endpoint did not become ready')
    await pause(500)
  }
  const result = spawnSync(
    process.execPath,
    [
      'node_modules/playwright/cli.js',
      'test',
      '--config=playwright.visual.config.ts',
      ...process.argv.slice(2),
    ],
    {
      stdio: 'inherit',
      env: {
        ...process.env,
        NODE_OPTIONS: '--no-deprecation --import=tsx/esm',
        PW_TEST_CONNECT_WS_ENDPOINT: `ws://127.0.0.1:${port}${route}`,
        PW_TEST_CONNECT_EXPOSE_NETWORK: '<loopback>',
      },
    },
  )
  if (result.error) throw result.error
  process.exitCode = result.status ?? 1
} finally {
  docker('stop', '--time', '3', container)
}

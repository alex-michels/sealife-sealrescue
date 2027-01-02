import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'

const image =
  'caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0'
const template = readFileSync('deploy/Caddyfile', 'utf8').replaceAll('\r\n', '\n')
const dormant = template.replace(/^import public_sites$/m, '# import public_sites')
const launched = dormant.replace(/^# import public_sites$/m, 'import public_sites')
function check(config) {
  const job = spawnSync(
    'docker',
    [
      'run',
      '--rm',
      '--network',
      'none',
      '--interactive',
      image,
      'caddy',
      'adapt',
      '--config',
      '-',
      '--adapter',
      'caddyfile',
      '--validate',
    ],
    {
      input: config,
      encoding: 'utf8',
      timeout: 120000,
    },
  )
  assert.equal(job.status, 0, job.stderr)
  return JSON.parse(job.stdout)
}
test('M0-T03 · validated default has no public listeners', () => {
  assert.equal(check(dormant)?.apps?.http?.servers, undefined)
})
test('M0-T03 · enabled HTTPS profile includes two origins and permanent www redirects', () => {
  const model = check(launched)
  const servers = Object.values(model.apps.http.servers)
  const entries = servers.flatMap((server) => server.routes)
  const hosts = entries.flatMap((route) => route.match?.flatMap((m) => m.host ?? []) ?? []).sort()
  assert.deepEqual(hosts, [
    'sealife.info',
    'sealrescue.info',
    'www.sealife.info',
    'www.sealrescue.info',
  ])
  assert.deepEqual(
    servers.flatMap((server) => server.listen),
    [':443'],
  )
  const text = JSON.stringify(servers)
  assert.match(text, /127\.0\.0\.1:3000/)
  assert.match(text, /private, no-store/)
  assert.match(text, /nosniff/)
  assert.match(text, /request_body/)
  for (const name of ['sealife', 'sealrescue']) {
    const output = JSON.stringify(
      entries.find((r) => r.match?.[0]?.host?.includes('www.' + name + '.info')),
    )
    assert.ok(output.includes('https://' + name + '.info{http.request.uri}'))
    assert.match(output, /308/)
  }
})

test('M0-T03 · proxy sends the original host and only preserves long-lived cache on static assets', () => {
  // Exercise real Caddy handlers on loopback in an isolated container. No DNS, ACME or exposed port.
  const origin = `:3000 {
	header Cache-Control "public, max-age=31536000, immutable"
	respond "origin {host}" 200
}`
  const local =
    '{\n admin off\n auto_https off\n}\n' +
    launched
      .replace('sealife.info, sealrescue.info {', 'http://sealife.info, http://sealrescue.info {')
      .replace(/www\.(sealife|sealrescue)\.info \{/g, 'http://www.$1.info {') +
    '\n' +
    origin +
    '\n'
  const exercise = `
cat > /tmp/fixture.caddy
caddy start --adapter caddyfile --config /tmp/fixture.caddy
for host in sealife.info sealrescue.info; do
  for path in / /ru /en/terms /de/privacy /api/site-search /admin; do
    wget -S -O /tmp/body "http://$host$path" 2>/tmp/headers
    grep -i 'Cache-Control: private, no-store' /tmp/headers
    grep -i 'X-Content-Type-Options: nosniff' /tmp/headers
    grep -Fx "origin $host" /tmp/body
  done
  for path in /_next/static/chunks/fixture.js /games/fixture-v1/game.js /api/media/file/fixture.webp; do
    wget -S -O /tmp/body "http://$host$path" 2>/tmp/headers
    grep -i 'Cache-Control: public, max-age=31536000, immutable' /tmp/headers
  done
done
`
  const job = spawnSync(
    'docker',
    [
      'run',
      '--rm',
      '--network',
      'none',
      '--add-host',
      'sealife.info:127.0.0.1',
      '--add-host',
      'sealrescue.info:127.0.0.1',
      '--interactive',
      image,
      'sh',
      '-ec',
      exercise,
    ],
    { input: local, encoding: 'utf8', timeout: 45000 },
  )
  assert.equal(job.status, 0, job.stderr + job.stdout)
})

test('SR-12 · dormant alias is valid and produces fixed EN and RU locations over real HTTP', () => {
  const enabled = launched.replace(/^# import sealrun_redirect$/m, 'import sealrun_redirect')
  const servers = Object.values(check(enabled).apps.http.servers)
  const alias = servers
    .flatMap((server) => server.routes)
    .find((r) => r.match?.[0]?.host?.includes('sealrun.sealife.info'))
  assert.ok(alias)
  assert.doesNotMatch(JSON.stringify(alias), /reverse_proxy|http\.request\.uri/)
  // Keep this test completely offline, including name resolution and ACME.
  const config =
    '{\n admin off\n auto_https off\n}\n' +
    dormant
      .replace(/^# import sealrun_redirect$/m, 'import sealrun_redirect')
      .replace('sealrun.sealife.info {', 'http://sealrun.sealife.info {')
  const exercise = `
cat > /tmp/fixture.caddy
caddy start --adapter caddyfile --config /tmp/fixture.caddy
check_location() {
  printf 'HEAD %s HTTP/1.1\\r\\nHost: sealrun.sealife.info\\r\\nConnection: close\\r\\n\\r\\n' "$1" | nc -w 3 127.0.0.1 80 | tr -d '\\r' >/tmp/headers
  grep '^HTTP/1.1 301 ' /tmp/headers
  grep -iFx "Location: https://sealife.info/$2/games/seal-run" /tmp/headers
}
for route in / /de /en/launch /rubble '/?lang=ru'; do check_location "$route" en; done
for route in /ru /ru/ '/ru/legacy?campaign=ignored'; do check_location "$route" ru; done
`
  const job = spawnSync(
    'docker',
    ['run', '--rm', '--network', 'none', '--interactive', image, 'sh', '-ec', exercise],
    { input: config, encoding: 'utf8', timeout: 45000 },
  )
  assert.equal(job.status, 0, job.stderr + job.stdout)
})

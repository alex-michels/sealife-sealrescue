import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { lstat, mkdir, mkdtemp, realpath, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { activate, layout, localGet, prune, runtimeEnv } from '../../scripts/release.mjs'
import { requireSchema } from '../../scripts/release-schema.mjs'

const qa = layout('qa')
const prod = layout('production')
const sample = [
  'PAYLOAD_SECRET=' + 'z'.repeat(32),
  'DEPLOY_TARGET=qa',
  'MEDIA_DIR=/opt/sealife-qa/shared/media',
  'SERVER_URL=http://127.0.0.1:3001',
  'DATABASE_URI=postgresql://test:demo@127.0.0.1/qa_test?sslmode=require',
].join('\n')
test('M0-T02 · private QA has separate identity, environment, port and upload directory', () => {
  assert.equal(qa.service, 'sealife-qa')
  assert.equal(qa.port, 3001)
  assert.equal(prod.service, 'sealife')
  assert.equal(prod.port, 3000)
  assert.notEqual(prod.envFile, qa.envFile)
  assert.equal(runtimeEnv(sample, qa).MEDIA_DIR, qa.root + '/shared/media')
  const complete = sample
    .replace('DEPLOY_TARGET=qa', 'DEPLOY_TARGET=production')
    .replace('http://127.0.0.1:3001', 'https://sealife.info')
    .replace('sealife-qa', 'sealife')
  assert.equal(runtimeEnv(complete, prod).SERVER_URL, 'https://sealife.info')
  assert.throws(() => layout('../production'))
  assert.throws(() => runtimeEnv(sample, prod))
  assert.throws(() => runtimeEnv(complete, qa))
})
test('M0-T02 · reject placeholders, overrides and cross-environment mistakes', () => {
  for (const text of [
    sample.replace('z'.repeat(32), 'CHANGEME' + 'a'.repeat(40)),
    sample.replace('z'.repeat(32), 'short'),
    sample.replace('shared/media', 'releases/new/media'),
    sample.replace('sealife-qa', 'sealife'),
    sample.replace('postgresql://', 'file://'),
    sample.replace('127.0.0.1:3001', '127.0.0.1:3000'),
    sample.replace('MEDIA_DIR', 'export MEDIA_DIR'),
    sample.replace('DATABASE_URI', 'OTHER_URI'),
    sample.replace('DATABASE_URI=', 'DATABASE_URI= '),
    sample + '&host=localhost',
    sample + '\nMEDIA_DIR=/tmp',
    sample + '\nPORT=3000',
    sample + '\nNODE_OPTIONS=--version',
  ])
    assert.throws(() => runtimeEnv(text, qa))
})
test('M0-T02 · fail closed on missing tables and mismatched field definitions', () => {
  const ref = {
    'table.users': 'a',
    'table.media': 'b',
    'table.rescue_centers': 'c',
    'enum.name': 'd',
  }
  assert.doesNotThrow(() => requireSchema(ref, { ...ref, 'table.other': 'optional' }))
  assert.throws(() => requireSchema({}, {}))
  assert.throws(() => requireSchema(ref, { 'table.media': 'b' }))
  assert.throws(() => requireSchema(ref, { ...ref, 'table.media': 'other' }))
  assert.throws(() => requireSchema(ref, { ...ref, 'enum.name': 'other' }))
})
test('M0-T02 · private smoke sends the real Host and path exclusively to loopback', async (t) => {
  const server = createServer((req, res) => {
    assert.equal(req.method, 'GET')
    assert.equal(req.headers['x-forwarded-proto'], 'https')
    assert.equal(req.headers.cookie, undefined)
    if (req.url === '/empty') {
      res.writeHead(204)
      res.end()
      return
    }
    res.end(req.headers.host + req.url)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const get = localGet(server.address().port)
  for (const host of ['sealife.info', 'sealrescue.info']) {
    const res = await get(new URL('https://' + host + '/ru?x=1'), {
      signal: AbortSignal.timeout(2000),
    })
    assert.equal(await res.text(), host + '/ru?x=1')
  }
  assert.equal((await get(new URL('https://sealife.info/empty'), {})).status, 204)
  await assert.rejects(get(new URL('https://example.test/'), {}))
})

const id = (n) => 'b'.repeat(40) + '-' + n + '-1'
const linux = { skip: process.platform !== 'linux' }
async function fixture(t) {
  const base = await realpath(tmpdir())
  const root = await mkdtemp(join(base, 'sealife-release-'))
  t.after(async () => {
    assert.equal(await realpath(root), root)
    assert.equal(dirname(root), base)
    assert.match(basename(root), /^sealife-release-[\w-]+$/)
    await rm(root, { recursive: true })
  })
  const releases = join(root, 'releases')
  const first = join(releases, 'a'.repeat(40))
  const next = join(releases, id(1))
  const current = join(root, 'current')
  const media = join(root, 'shared', 'media')
  for (const dir of [first, next, media]) await mkdir(dir, { recursive: true })
  await writeFile(join(media, 'cover.jpg'), 'keep')
  return { root, releases, first, next, current, media }
}
test('M0-T02 · validate the switched release before retiring anything', linux, async (t) => {
  const { root, first, next, current, media } = await fixture(t)
  await symlink(first, current)
  const log = []
  await activate(root, id(1), {
    service: async (a) => {
      assert.equal(await realpath(current), next)
      log.push(a)
    },
    probe: async () => log.push('check'),
    retire: async (dir, active, previous) => {
      assert.deepEqual([dir, active, previous], [root, next, first])
      log.push('retire')
    },
  })
  assert.deepEqual(log, ['restart', 'check', 'retire'])
  assert.deepEqual(await readdir(media), ['cover.jpg'])
  assert.equal(await realpath(current), next)
  await assert.rejects(activate(root, id(1), {}), /already active/)
})
test(
  'M0-T02 · failed restart or failed smoke restores the prior pointer and restarts it',
  linux,
  async (t) => {
    for (const failure of ['restart', 'smoke']) {
      const { root, first, next, current } = await fixture(t)
      await symlink(first, current)
      const log = []
      await assert.rejects(
        activate(root, id(1), {
          service: async (a) => {
            log.push([a, await realpath(current)])
            if (failure === 'restart' && log.length === 1) throw Error('restart')
          },
          probe: async () => {
            throw Error('unhealthy')
          },
          retire: async () => log.push('unexpected retirement'),
        }),
        /Failed to validate release/,
      )
      assert.equal(await realpath(current), first)
      assert.deepEqual(log, [
        ['restart', next],
        ['restart', first],
      ])
      assert.ok((await lstat(next)).isDirectory())
    }
  },
)
test(
  'M0-T02 · invalid paths and unexpected symlinks are refused before service changes',
  linux,
  async (t) => {
    const { root, current, releases, media } = await fixture(t)
    await assert.rejects(activate(root, '../../shared', {}), /Invalid release name/)
    await symlink(media, join(releases, id(2)))
    await assert.rejects(activate(root, id(2), {}), /Unsafe deployment path/)
    await symlink(media, current)
    await assert.rejects(activate(root, id(1), {}), /Unexpected active release/)
    assert.equal(await realpath(current), media)
  },
)
test(
  'M0-T02 · failed initial activation stops the service and removes the failed pointer',
  linux,
  async (t) => {
    const { root, current } = await fixture(t)
    const log = []
    await assert.rejects(
      activate(root, id(1), {
        service: async (a) => log.push(a),
        probe: async () => {
          throw Error('failure')
        },
      }),
      /Failed to validate/,
    )
    assert.deepEqual(log, ['restart', 'stop'])
    await assert.rejects(lstat(current), { code: 'ENOENT' })
  },
)
test(
  'M0-T02 · retention preserves rollback, uploads, aliases, legacy and unmanaged directories',
  linux,
  async (t) => {
    const { root, current, releases, media, next, first } = await fixture(t)
    await symlink(next, current)
    for (let i = 2; i <= 10; i++) await mkdir(join(releases, id(i)))
    await symlink(media, join(releases, id(11)))
    await mkdir(join(releases, 'personal'))
    await prune(root, next, join(releases, id(2)))
    const list = await readdir(releases)
    assert.equal(list.length, 8)
    for (const name of ['personal', basename(first), id(1), id(2), id(11)])
      assert.ok(list.includes(name))
    assert.deepEqual(await readdir(media), ['cover.jpg'])
    await assert.rejects(prune(root, first, next), /Current release changed/)
  },
)

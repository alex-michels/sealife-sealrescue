import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

const gitBash = join(process.env.ProgramFiles || 'C:/Program Files', 'Git/bin/bash.exe')
const bash = process.platform === 'win32' && existsSync(gitBash) ? gitBash : 'bash'
const marker = 'DUMMY_LOCAL_SETTING=synthetic-fixture-only'
const output = 'example server'

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'sealife-bundle-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  for (const path of ['scripts', '.next/standalone/.next', '.next/static', 'public/.well-known']) {
    await mkdir(join(dir, path), { recursive: true })
  }
  for (const script of ['assemble-standalone.sh', 'prepare-release.sh']) {
    await copyFile(
      new URL('../../scripts/' + script, import.meta.url),
      join(dir, 'scripts', script),
    )
  }
  for (const path of [
    '.next/standalone/server.js',
    '.next/standalone/.next/BUILD_ID',
    '.next/static/app.js',
    'public/.well-known/example',
  ]) {
    await writeFile(join(dir, path), path)
  }
  function run(env = {}, prepare = false) {
    const script = prepare ? 'prepare-release.sh' : 'assemble-standalone.sh'
    const result = spawnSync(bash, ['scripts/' + script, output], {
      cwd: dir,
      env: { ...process.env, GITHUB_ACTIONS: '', VERIFY_RELEASE: '', ...env },
      encoding: 'utf8',
      timeout: 15000,
    })
    if (result.error) throw result.error
    assert.doesNotMatch(result.stdout + result.stderr, /DUMMY_LOCAL_SETTING|synthetic-fixture-only/)
    return result
  }
  return { dir, run }
}

test('M0-T05 · local assembly keeps assets and dotfiles but never bundles environment files', async (t) => {
  const { dir, run } = await fixture(t)
  const names = ['.env', '.env.production', '.env.local', '.ENV.test']
  for (const name of names) await writeFile(join(dir, '.next/standalone', name), marker)
  const result = run()
  assert.equal(result.status, 0, result.stderr)
  const dest = join(dir, output)
  assert.deepEqual((await readdir(dest)).sort(), ['.next', 'public', 'server.js'])
  for (const name of names)
    assert.equal(await readFile(join(dir, '.next/standalone', name), 'utf8'), marker)
  for (const [path, original] of [
    ['.next/BUILD_ID', '.next/standalone/.next/BUILD_ID'],
    ['.next/static/app.js', '.next/static/app.js'],
    ['public/.well-known/example', 'public/.well-known/example'],
    ['server.js', '.next/standalone/server.js'],
  ])
    assert.equal(await readFile(join(dest, path), 'utf8'), original)
})

for (const [file, env] of [
  ['.next/standalone/.env', { GITHUB_ACTIONS: 'true' }],
  ['.next/standalone/.env.production', { VERIFY_RELEASE: '1' }],
  ['.next/standalone/.next/.env.local', {}],
  ['public/.well-known/.ENV', {}],
  ['.next/static/.env', {}],
]) {
  test('M0-T05 · refuse ' + file + ' before creating any artifact', async (t) => {
    const { dir, run } = await fixture(t)
    await writeFile(join(dir, file), marker)
    const result = run(env)
    assert.equal(result.status, 1, result.stderr)
    assert.match(result.stderr, /Unexpected environment file/)
    assert.equal(existsSync(join(dir, output)), false)
    assert.equal(await readFile(join(dir, file), 'utf8'), marker)
  })
}

test('M0-T05 · independent packaging guard catches settings added after assembly', async (t) => {
  const { dir, run } = await fixture(t)
  assert.equal(run().status, 0)
  await writeFile(join(dir, output, 'public/.well-known/.env.production'), marker)
  const result = run({}, true)
  assert.equal(result.status, 1, result.stderr)
  assert.match(result.stderr, /Unexpected environment file/)
  assert.equal(existsSync(join(dir, output, '.release')), false)
})

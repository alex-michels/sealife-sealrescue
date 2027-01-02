// Run from the uploaded release. Only operator-invoked activation touches systemd or the current link.
import { execFile } from 'node:child_process'
import { lstat, readFile, realpath, readdir, rename, symlink, unlink, rm } from 'node:fs/promises'
import { request } from 'node:http'
import { basename, dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { parseEnv, promisify } from 'node:util'
import { smoke, targets } from './deploy-smoke.mjs'
import { inspectSchema, requireSchema } from './release-schema.mjs'

const run = promisify(execFile)
const releasePattern = /^[a-f0-9]{40}-[1-9]\d*-[1-9]\d*$/
const existingPattern = /^[a-f0-9]{40}(?:-[1-9]\d*-[1-9]\d*)?$/
const endpoints = targets('https://sealife.info', 'https://sealrescue.info')

export function layout(target) {
  if (!['qa', 'production'].includes(target)) throw Error('Unknown deployment environment')
  const service = target === 'qa' ? 'sealife-qa' : 'sealife'
  return {
    target,
    service,
    port: target === 'qa' ? 3001 : 3000,
    root: '/opt/' + service,
    envFile: '/etc/' + service + '/.env',
  }
}

export function runtimeEnv(text, where) {
  // systemd EnvironmentFile= and parseEnv have different quoting and comment rules.
  // Keep required values single-line and unquoted. Encode password punctuation in the URI.
  const required = ['DEPLOY_TARGET', 'PAYLOAD_SECRET', 'DATABASE_URI', 'MEDIA_DIR', 'SERVER_URL']
  const env = parseEnv(text)
  for (const name of required) {
    const lines = text
      .split(/\r?\n/)
      .filter((line) => new RegExp('^\\s*(?:export\\s+)?' + name + '\\s*=').test(line))
    if (
      lines.length !== 1 ||
      !lines[0].startsWith(name + '=') ||
      !env[name] ||
      lines[0] !== name + '=' + env[name] ||
      /[\s\\#'"]/u.test(env[name]) ||
      /CHANGEME|YOUR_SECRET_HERE/.test(env[name])
    )
      throw Error('Missing or ambiguous runtime configuration')
  }
  for (const key of [
    'HOSTNAME',
    'NODE_ENV',
    'PORT',
    'NODE_OPTIONS',
    'LD_PRELOAD',
    'LD_LIBRARY_PATH',
  ]) {
    if (Object.hasOwn(env, key)) throw Error('Use the service unit for runtime defaults')
  }
  const db = URL.parse(env.DATABASE_URI)
  if (
    !db ||
    !['postgresql:', 'postgres:'].includes(db.protocol) ||
    !db.hostname ||
    db.pathname.length < 2 ||
    db.searchParams.has('host') ||
    db.hash
  )
    throw Error('Invalid DB settings')
  if (
    env.PAYLOAD_SECRET.length < 32 ||
    env.DEPLOY_TARGET !== where.target ||
    env.MEDIA_DIR !== where.root + '/shared/media'
  )
    throw Error('Wrong target or incomplete release configuration')
  const origins =
    where.target === 'qa'
      ? ['http://127.0.0.1:3001', 'http://localhost:3001']
      : endpoints.map((site) => site.origin)
  if (!origins.includes(env.SERVER_URL)) throw Error('Wrong release origin')
  return env
}

export function localGet(port) {
  return (url, { signal }) =>
    new Promise((resolve, reject) => {
      if (!endpoints.some((site) => url.origin === site.origin))
        return reject(Error('Unexpected smoke destination'))
      const req = request(
        {
          host: '127.0.0.1',
          port,
          path: url.pathname + url.search,
          method: 'GET',
          signal,
          headers: { host: url.hostname, 'x-forwarded-proto': 'https' },
        },
        (res) => {
          const headers = new Headers()
          for (const [key, value] of Object.entries(res.headers))
            if (value) headers.set(key, String(value))
          if ([204, 205, 304].includes(res.statusCode)) {
            res.resume()
            resolve(new Response(null, { headers, status: res.statusCode }))
          } else resolve(new Response(Readable.toWeb(res), { headers, status: res.statusCode }))
        },
      )
      req.once('error', reject)
      req.end()
    })
}

async function ensureDirectory(path) {
  if ((await realpath(path)) !== path || !(await lstat(path)).isDirectory())
    throw Error('Unsafe deployment path')
}
async function current(root) {
  const file = join(root, 'current')
  try {
    if (!(await lstat(file)).isSymbolicLink()) throw Error('Expected a symlink')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
  const location = await realpath(file)
  if (dirname(location) !== join(root, 'releases') || !existingPattern.test(basename(location)))
    throw Error('Unexpected active release')
  return location
}
async function point(root, path) {
  await ensureDirectory(root)
  const temp = join(root, '.activating-' + process.pid)
  await symlink(path, temp, process.platform === 'win32' ? 'junction' : 'dir')
  try {
    await rename(temp, join(root, 'current'))
  } catch (error) {
    await unlink(temp)
    throw error
  }
}

/** Only after smoke succeeds. Leave other directories, symlinks, active and previous releases alone. */
export async function prune(root, active, previous) {
  if ((await current(root)) !== active) throw Error('Current release changed')
  const base = join(root, 'releases')
  await ensureDirectory(base)
  const candidates = []
  for (const dir of await readdir(base, { withFileTypes: true })) {
    if (!dir.isDirectory() || !releasePattern.test(dir.name)) continue
    const path = join(base, dir.name)
    await ensureDirectory(path)
    candidates.push({ path, mtime: (await lstat(path)).mtimeMs })
  }
  const keep = new Set([active, previous].filter(Boolean))
  for (const { path } of candidates.sort((a, b) => b.mtime - a.mtime)) {
    if (keep.size < 5) keep.add(path)
    else if (!keep.has(path)) {
      if ((await current(root)) !== active) throw Error('Current release changed')
      await ensureDirectory(path)
      await rm(path, { recursive: true })
    }
  }
}

export async function activate(root, id, { service, probe, retire = prune }) {
  if (!releasePattern.test(id)) throw Error('Invalid release name')
  const dir = join(root, 'releases', id)
  for (const item of [root, join(root, 'releases'), dir, join(root, 'shared', 'media')])
    await ensureDirectory(item)
  const previous = await current(root)
  if (previous === dir) throw Error('Release already active')
  await point(root, dir)
  try {
    await service('restart')
    await probe()
  } catch {
    if ((await current(root)) !== dir) throw Error('Current release changed during checks')
    if (previous) {
      await point(root, previous)
      await service('restart')
    } else {
      await unlink(join(root, 'current'))
      await service('stop')
    }
    throw Error('Failed to validate release')
  }
  await retire(root, dir, previous)
}

async function main() {
  const [target, id, mode] = process.argv.slice(2)
  if (target === '--schema-only') {
    const url = URL.parse(process.env.DATABASE_URI ?? '')
    if (
      !url ||
      !['localhost', '127.0.0.1'].includes(url.hostname) ||
      !['/release_check', '/sealife_test'].includes(url.pathname)
    )
      throw Error('Use an isolated verification DB')
    requireSchema(
      JSON.parse(await readFile('.release/schema.json', 'utf8')),
      await inspectSchema(url.href),
    )
    console.log('Release schema verified')
    return
  }
  const where = layout(target)
  if (
    !releasePattern.test(id) ||
    !['strict', 'bootstrap'].includes(mode) ||
    (mode === 'bootstrap' && target !== 'qa')
  )
    throw Error('Invalid launch mode')
  if (process.cwd() !== join(where.root, 'releases', id))
    throw Error('Unexpected release directory')
  const env = runtimeEnv(await readFile(where.envFile, 'utf8'), where)
  const expected = JSON.parse(await readFile('.release/schema.json', 'utf8'))
  requireSchema(expected, await inspectSchema(env.DATABASE_URI))
  await activate(where.root, id, {
    service: (action) =>
      run('sudo', ['-n', '/usr/bin/systemctl', action, where.service], { timeout: 60000 }),
    probe: async () => {
      await smoke(endpoints, mode === 'bootstrap', { request: localGet(where.port) })
      if (where.target === 'production') await smoke(endpoints, false)
    },
  })
}
if (import.meta.main)
  main().catch(() => {
    console.error(
      'Release checks failed. Inspect the active link and service, verify schema and runtime settings before retrying.',
    )
    process.exitCode = 1
  })

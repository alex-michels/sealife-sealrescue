// Installed as root-owned, read-only code outside all user-controlled release directories.
import { execFileSync } from 'node:child_process'
import { chown, chmod, lstat, open, realpath, rename, unlink } from 'node:fs/promises'
import { secretLocation, requiredKeys, runtimeEnv } from './runtime-settings.mjs'

const allowed = new Set([
  ...requiredKeys,
  'NEXT_PUBLIC_PLAUSIBLE_SRC',
  'MEDIA_STORAGE',
  'MEDIA_BUCKET',
  'MEDIA_ACCESS_KEY',
  'MEDIA_SECRET_KEY',
  'MEDIA_CDN_SERVE',
  'SEARCH_PORT',
  'SEARCH_QUERY_KEY',
  'STAFF_MFA_REQUIRED',
  'STAFF_MFA_KEYS',
  'SUPPORT_RU_JSON',
  'SUPPORT_EN_JSON',
  'SUPPORT_GOALS_JSON',
  'TURNSTILE_SECRET_KEY',
  'TURNSTILE_SITE_KEY',
  'CONTENT_ADMIN_USER_ID',
  'SEO_AGENT_USER_ID',
  'TRANSLATOR_AGENT_USER_ID',
  'COMPLIANCE_AGENT_USER_ID',
])
export function formatEnvironment(service, values) {
  const where = secretLocation(service)
  if (typeof values !== 'object' || Array.isArray(values) || !values)
    throw Error('Invalid runtime settings')
  let output = ''
  for (const [key, value] of Object.entries(values)) {
    if (
      !allowed.has(key) ||
      typeof value !== 'string' ||
      /[\p{Cc}\u2028\u2029]/u.test(value) ||
      Buffer.byteLength(value) > 64000
    ) {
      throw Error('Unsupported runtime value')
    }
    if (requiredKeys.includes(key)) output += key + '=' + value + '\n'
    else {
      // A single-quoted or backtick value can carry compact JSON without interpreting slashes.
      const delimiter = value.includes("'") ? String.fromCharCode(96) : "'"
      if (value.includes(delimiter)) throw Error('Ambiguous runtime quoting')
      output += key + '=' + delimiter + value + delimiter + '\n'
    }
  }
  const parsed = runtimeEnv(output, where)
  for (const [key, value] of Object.entries(values)) {
    if (parsed[key] !== value) throw Error('Runtime configuration round trip failed')
  }
  return output
}

async function protect(path, mode, directory = false) {
  const attrs = await lstat(path)
  if (
    (directory ? !attrs.isDirectory() : !attrs.isFile()) ||
    attrs.uid !== 0 ||
    (await realpath(path)) !== path ||
    (attrs.mode & 0o777) !== mode ||
    (!directory && (attrs.nlink !== 1 || attrs.size > 1024 * 1024))
  ) {
    throw Error('Unsafe credential file')
  }
}
async function prepare(service) {
  if (process.getuid() !== 0) throw Error('Use the dedicated root service')
  const where = secretLocation(service)
  await protect(where.config, 0o700, true)
  await protect(where.key, 0o600)
  await protect(where.encrypted, 0o600)
  await protect(where.state, 0o750, true)
  // The account and paths come from a fixed table. No shell, external services or agent credentials.
  const gid = Number(execFileSync('/usr/bin/id', ['-g', where.user], { encoding: 'utf8' }).trim())
  if (!Number.isSafeInteger(gid) || gid <= 0) throw Error('Invalid service group')
  const json = execFileSync(
    '/usr/local/bin/sops',
    ['decrypt', '--input-type', 'json', '--output-type', 'json', where.encrypted],
    {
      env: { SOPS_AGE_KEY_FILE: where.key, PATH: '/usr/bin:/bin', HOME: '/nonexistent' },
      stdio: ['ignore', 'pipe', 'ignore'],
      encoding: 'utf8',
      timeout: 20000,
      maxBuffer: 1024 * 1024,
    },
  )
  const contents = formatEnvironment(service, JSON.parse(json))
  await chown(where.state, 0, gid)
  await chmod(where.state, 0o750)
  const temp = where.active + '.' + process.pid
  const file = await open(temp, 'wx', 0o600)
  try {
    try {
      await file.writeFile(contents)
      await file.chown(0, gid)
      await file.chmod(0o640)
      await file.sync()
    } finally {
      await file.close()
    }
    await rename(temp, where.active)
  } catch (error) {
    await unlink(temp)
    throw error
  }
}
if (import.meta.main)
  prepare(process.argv[2]).catch(() => {
    console.error(
      'Cannot prepare runtime credentials. Verify the service identity, protected files and settings.',
    )
    process.exitCode = 1
  })

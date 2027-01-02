// Imported by the unprivileged release job and by the installed SOPS service.
import { parseEnv } from 'node:util'
import { lstat } from 'node:fs/promises'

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
  const required = requiredKeys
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
    // Independent of the secrets file so that rotating it cannot switch off staff MFA.
    'STAFF_MFA_POLICY',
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
      : ['https://sealife.info', 'https://sealrescue.info']
  if (!origins.includes(env.SERVER_URL)) throw Error('Wrong release origin')
  return env
}

export const requiredKeys = [
  'DEPLOY_TARGET',
  'PAYLOAD_SECRET',
  'DATABASE_URI',
  'MEDIA_DIR',
  'SERVER_URL',
]

export function secretLocation(service) {
  const where = layout(
    service === 'sealife-qa' ? 'qa' : service === 'sealife' ? 'production' : null,
  )
  const config = '/etc/' + where.service + '/private'
  const state = '/run/sealife-credentials-' + where.service
  return {
    ...where,
    config,
    state,
    user: service === 'sealife' ? 'deploy-sealife' : 'deploy-qa',
    active: state + '/runtime.env',
    override: '/etc/systemd/system/' + service + '.service.d/40-sops.conf',
    key: config + '/age.key',
    encrypted: config + '/runtime.sops.json',
  }
}

// A selected SOPS profile never falls back to the old env file, even if decryption failed.
export async function activeEnvironment(target, inspect = lstat) {
  const where = secretLocation(layout(target).service)
  try {
    const drop = await inspect(where.override)
    if (!drop.isFile() || drop.uid !== 0 || (drop.mode & 0o022) !== 0)
      throw Error('Invalid runtime configuration selector')
  } catch (error) {
    if (error.code === 'ENOENT') return where.envFile
    throw error
  }
  const runtime = await inspect(where.active)
  if (!runtime.isFile() || runtime.uid !== 0 || (runtime.mode & 0o777) !== 0o640)
    throw Error('Invalid runtime file')
  return where.active
}

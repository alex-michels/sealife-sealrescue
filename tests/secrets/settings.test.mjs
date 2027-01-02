import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { parseEnv } from 'node:util'
import { formatEnvironment } from '../../scripts/prepare-credentials.mjs'
import { activeEnvironment, runtimeEnv, secretLocation } from '../../scripts/runtime-settings.mjs'

const qa = {
  PAYLOAD_SECRET: 'x'.repeat(32),
  DEPLOY_TARGET: 'qa',
  MEDIA_DIR: '/opt/sealife-qa/shared/media',
  SERVER_URL: 'http://127.0.0.1:3001',
  DATABASE_URI: 'postgresql://test:test@127.0.0.1/qa_test',
}
test('M0-T05 · credentials are scoped per unit and round trip compact JSON and empty values', () => {
  const values = {
    ...qa,
    STAFF_MFA_KEYS: JSON.stringify({ 1: 'example' }),
    SUPPORT_EN_JSON: JSON.stringify({ name: "Seal's fund #1" }),
    NEXT_PUBLIC_PLAUSIBLE_SRC: '',
  }
  assert.deepEqual({ ...parseEnv(formatEnvironment('sealife-qa', values)) }, values)
  assert.throws(() => formatEnvironment('sealife', values))
  assert.throws(() => secretLocation('sealife/../other'))
  const prod = secretLocation('sealife')
  const stage = secretLocation('sealife-qa')
  for (const key of ['user', 'config', 'active', 'key', 'encrypted', 'override'])
    assert.notEqual(prod[key], stage[key])
})
test('M0-T05 · no startup flags, index keys, external provider credentials, or multiline assignments', () => {
  for (const bad of [
    { PATH: '/bin' },
    { NODE_OPTIONS: '--version' },
    { SEARCH_INDEX_KEY: 'scoped-writer' },
    { OPENAI_API_KEY: 'other-role' },
    { MEDIA_ACCESS_KEY: 'one\nsecond' },
    { SERVER_URL: 'http://localhost:3001 # other' },
    { SEARCH_PORT: 7700 },
    { TURNSTILE_SITE_KEY: 'x\u0000y' },
    { STAFF_MFA_KEYS: '\r' },
    { PAYLOAD_SECRET: 'CHANGEME' },
    { DATABASE_URI: 'postgres://host/' },
  ])
    assert.throws(() => formatEnvironment('sealife-qa', { ...qa, ...bad }))
})
test('M0-T15 · only the service manager supplies the staff MFA policy', () => {
  const legacy = formatEnvironment('sealife-qa', qa)
  for (const value of ['', '0', 'required']) {
    assert.throws(() => formatEnvironment('sealife-qa', { ...qa, STAFF_MFA_POLICY: value }))
    assert.throws(() =>
      runtimeEnv(legacy + 'STAFF_MFA_POLICY=' + value + '\n', secretLocation('sealife-qa')),
    )
  }
})

test('M0-T05 · an enabled profile never falls back to the legacy file', async () => {
  const where = secretLocation('sealife-qa')
  const attrs = (mode, uid = 0) => ({ mode, uid, isFile: () => true })
  const absent = () => {
    throw Object.assign(Error('Missing'), { code: 'ENOENT' })
  }
  assert.equal(await activeEnvironment('qa', absent), where.envFile)
  assert.equal(
    await activeEnvironment('qa', async (file) =>
      file === where.override ? attrs(0o644) : attrs(0o640),
    ),
    where.active,
  )
  for (const fail of [
    absent,
    () => attrs(0o644),
    () => attrs(0o640, 1001),
    () => ({ ...attrs(0o640), isFile: () => false }),
  ]) {
    await assert.rejects(
      activeEnvironment('qa', async (file) => (file === where.override ? attrs(0o644) : fail())),
    )
  }
  await assert.rejects(activeEnvironment('qa', async () => attrs(0o666)))
  await assert.rejects(
    activeEnvironment('qa', async () => {
      throw Object.assign(Error('Denied'), { code: 'EACCES' })
    }),
  )
})

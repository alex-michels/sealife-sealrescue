import { readFile } from 'node:fs/promises'
import { Secret, TOTP } from 'otpauth'
import { afterEach, expect, it, vi } from 'vitest'
import {
  challenge,
  type ChallengeState,
  keyVersion,
  LOCK_MS,
  matchedStep,
  mfaEnabled,
  staffKey,
} from '@/auth/staffMfa'

const newSeed = () => new Secret({ size: 20 }).base32
const seed = Secret.fromUTF8('12345678901234567890').base32
const user = { id: 20, secret: seed }
const initial: ChallengeState = {
  key_version: keyVersion(seed),
  last_step: -1,
  sessions: [],
  failures: 0,
  failed_at: null,
}
const now = Date.UTC(2026, 9, 2, 12, 45, 10)
const generate = (timestamp: number, secret = seed) => new TOTP({ secret }).generate({ timestamp })

afterEach(() => {
  vi.unstubAllEnvs()
})

it('M0-T15 · missing, malformed, duplicated or incomplete enrollment fails closed', () => {
  vi.stubEnv('STAFF_MFA_POLICY', undefined)
  vi.stubEnv('STAFF_MFA_REQUIRED', '')
  vi.stubEnv('STAFF_MFA_KEYS', '')
  expect(mfaEnabled()).toBe(false)
  vi.stubEnv('STAFF_MFA_KEYS', JSON.stringify([user]))
  expect(mfaEnabled()).toBe(true)
  expect(staffKey(20)).toBeUndefined()
  vi.stubEnv('STAFF_MFA_REQUIRED', '1')
  expect(staffKey(20)).toBe(seed)
  expect(staffKey(21)).toBeUndefined()
  for (const raw of [
    '',
    'bad',
    '[]',
    '{}',
    'x'.repeat(100001),
    JSON.stringify([user, { ...user, id: 21 }]),
    JSON.stringify([user, { ...user, secret: newSeed() }]),
    JSON.stringify([{ ...user, secret: 'INVALID' }]),
    JSON.stringify([{ ...user, role: 'admin' }]),
  ]) {
    vi.stubEnv('STAFF_MFA_KEYS', raw)
    expect(mfaEnabled()).toBe(true)
    expect(staffKey(20)).toBeUndefined()
  }
})

it('M0-T15 · independent unit policy keeps enforcement on throughout interrupted provisioning', async () => {
  const unit = await readFile('deploy/50-staff-mfa.conf', 'utf8')
  expect(unit.split(/\r?\n/).filter((line) => line && !line.startsWith('#'))).toEqual([
    '[Service]',
    'Environment=STAFF_MFA_POLICY=required',
  ])
  vi.stubEnv('STAFF_MFA_POLICY', 'required')
  for (const missing of [undefined, '']) {
    vi.stubEnv('STAFF_MFA_REQUIRED', missing)
    vi.stubEnv('STAFF_MFA_KEYS', missing)
    expect(mfaEnabled()).toBe(true)
    expect(staffKey(20)).toBeUndefined()
    vi.stubEnv('STAFF_MFA_KEYS', JSON.stringify([user]))
    expect(staffKey(20)).toBeUndefined()
  }
  vi.stubEnv('STAFF_MFA_REQUIRED', '1')
  expect(staffKey(20)).toBe(seed)
  vi.stubEnv('STAFF_MFA_POLICY', 'unexpected')
  expect(mfaEnabled()).toBe(true)
  expect(staffKey(20)).toBeUndefined()
})

it('M0-T15 · requires six digits and allows a one-step clock drift', () => {
  for (const code of [
    undefined,
    0,
    {},
    ['123456'],
    ' 123456',
    '1234567',
    '１２３４５６',
    '12345',
  ]) {
    expect(matchedStep(seed, code, now)).toBeNull()
  }
  for (const delta of [-1, 0, 1]) {
    const time = now + delta * 30000
    expect(matchedStep(seed, generate(time), now)).toBe(Math.floor(time / 30000))
  }
})

it('M0-T15 · five failed attempts survive the login transaction, expire after 15 minutes and do not extend on retries', () => {
  let state = initial
  for (let n = 0; n < 5; n++) state = challenge(state, seed, '', 'same', now).state
  expect(state.failures).toBe(5)
  const blocked = challenge(state, seed, generate(now), 'blocked', now + 1)
  expect(blocked).toEqual({ accepted: false, state })
  expect(challenge(state, seed, generate(now + LOCK_MS), 'next', now + LOCK_MS)).toMatchObject({
    accepted: true,
    state: { failures: 0, failed_at: null, sessions: ['next'] },
  })
})

it('M0-T15 · rejects reused and older steps, bounds sessions and invalidates receipts on rotation', () => {
  const existing = { ...initial, sessions: Array.from({ length: 8 }, (_, n) => String(n)) }
  const { accepted, state } = challenge(existing, seed, generate(now), 'current', now)
  expect(accepted).toBe(true)
  expect(state.sessions).toEqual(['current', '0', '1', '2', '3', '4', '5', '6'])
  expect(challenge(state, seed, generate(now), 'replay', now).accepted).toBe(false)
  expect(challenge(state, seed, generate(now - 30000), 'old', now).accepted).toBe(false)
  const other = newSeed()
  const rotated = challenge(state, other, generate(now, other), 'renewed', now)
  expect(rotated.state.sessions).toEqual(['renewed'])
  expect(rotated.state.key_version).not.toBe(state.key_version)
})

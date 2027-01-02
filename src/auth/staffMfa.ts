import { createHash } from 'node:crypto'
import { TOTP } from 'otpauth'
import { z } from 'zod'

// Server-only. An invalid or incomplete rollout must never select password-only mode.
const accounts = z
  .array(
    z.strictObject({
      id: z.int().positive(),
      secret: z.string().regex(/^[A-Z2-7]{32}$/),
    }),
  )
  .min(1)
  .max(1000)

export function mfaEnabled() {
  // A separately installed service policy survives loss of both enrollment settings.
  return Boolean(
    process.env.STAFF_MFA_POLICY || process.env.STAFF_MFA_REQUIRED || process.env.STAFF_MFA_KEYS,
  )
}

export function staffKey(id: number): string | undefined {
  const policy = process.env.STAFF_MFA_POLICY
  if (policy && policy !== 'required') return
  if (process.env.STAFF_MFA_REQUIRED !== '1') return
  const raw = process.env.STAFF_MFA_KEYS
  if (!raw || raw.length > 100_000) return
  try {
    const rows = accounts.parse(JSON.parse(raw))
    if (
      new Set(rows.map((r) => r.id)).size !== rows.length ||
      new Set(rows.map((r) => r.secret)).size !== rows.length
    )
      return
    return rows.find((r) => r.id === id)?.secret
  } catch {
    // Never log a validation error containing a seed.
    return
  }
}

export function keyVersion(secret: string) {
  return createHash('sha256').update('sealife/staff/mfa/v1/').update(secret).digest('hex')
}

export function matchedStep(secret: string, value: unknown, timestamp: number) {
  if (typeof value !== 'string' || !/^[0-9]{6}$/.test(value)) return null
  const totp = new TOTP({ secret, digits: 6, period: 30, algorithm: 'SHA1' })
  const delta = totp.validate({ token: value, timestamp, window: 1 })
  if (delta === null) return null
  return Math.floor(timestamp / 30000) + delta
}

export const ATTEMPT_LIMIT = 5
export const LOCK_MS = 15 * 60 * 1000

export type ChallengeState = {
  last_step: number
  sessions: string[]
  failures: number
  failed_at: Date | null
  key_version: string
}

export function challenge(
  current: ChallengeState,
  secret: string,
  code: unknown,
  session: string,
  now: number,
) {
  const version = keyVersion(secret)
  const state =
    current.key_version === version
      ? current
      : { ...current, last_step: -1, sessions: [], key_version: version }
  const failures = state.failed_at && now < state.failed_at.getTime() + LOCK_MS ? state.failures : 0
  if (failures >= ATTEMPT_LIMIT) return { accepted: false, state }
  const step = matchedStep(secret, code, now)
  if (step === null || step <= state.last_step) {
    return {
      accepted: false,
      state: { ...state, failures: failures + 1, failed_at: new Date(now) },
    }
  }
  return {
    accepted: true,
    state: {
      key_version: version,
      last_step: step,
      sessions: [session, ...state.sessions].slice(0, 8),
      failures: 0,
      failed_at: null,
    },
  }
}

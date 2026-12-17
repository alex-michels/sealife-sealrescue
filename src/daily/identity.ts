import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'

export const DAILY_COOKIE = 'sl-daily'
export const lifetime = 48 * 60 * 60

// The form's start ticket makes double submits idempotent without setting a cookie on GET.
// A ticket cannot be used as a login cookie and never goes into the URL.
function signature(scope: 'start' | 'cookie', value: string) {
  const key = process.env.PAYLOAD_SECRET
  if (!key) throw new Error('Missing daily signing key')
  return createHmac('sha256', key)
    .update('daily:' + scope + ':' + value)
    .digest('hex')
}

export function dailyToken(
  scope: 'start' | 'cookie',
  now: Date,
  id = randomBytes(24).toString('hex'),
) {
  const expires = now.getTime() + (scope === 'start' ? 3_600_000 : lifetime * 1000)
  const value = id + '.' + expires
  return value + '.' + signature(scope, value)
}

const token = z.string().regex(/^[a-f0-9]{48}\.\d{13}\.[a-f0-9]{64}$/)

export function dailyId(scope: 'start' | 'cookie', input: unknown, now: Date) {
  const parsed = token.safeParse(input)
  if (!parsed.success) return null
  const [id, expires, mac] = parsed.data.split('.')
  if (Number(expires) <= now.getTime()) return null
  const actual = signature(scope, id + '.' + expires)
  return timingSafeEqual(Buffer.from(actual), Buffer.from(mac)) ? id : null
}

export function dailyKey(id: string) {
  return createHash('sha256')
    .update('daily:' + id)
    .digest('hex')
}

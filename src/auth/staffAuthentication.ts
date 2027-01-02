import { AuthenticationError, type Payload, type PayloadRequest } from 'payload'
import type { User } from '@/payload-types'
import { mfaEnabled, staffKey } from './staffMfa'
import { consumeCode, enrolledSession } from './staffMfaState'

// Both the Payload login and the password-reset operations call this hook after
// appending the new session and before returning credentials to the caller.
export async function requireStaffCode({ req, user }: { req: PayloadRequest; user: User }) {
  if (!mfaEnabled()) return user
  const secret = staffKey(user.id)
  const sid = user.sessions?.at(-1)?.id
  if (user.role !== 'agent' && secret && sid && typeof sid === 'string') {
    try {
      if (await consumeCode(user.id, secret, req.data?.otp, sid)) return user
    } catch {
      req.payload.logger.error('M0-T15 second-factor check unavailable')
    }
  }
  throw new AuthenticationError(req.t)
}

// Keep Payload's own signature, expiry, CSRF, account and session validation.
// An already signed password-only session, staff API key or automatic login
// has no receipt from requireStaffCode. This also gates /me and refresh.
export function guardStaffStrategies(payload: Payload) {
  payload.authStrategies = payload.authStrategies.map((strategy) => ({
    ...strategy,
    async authenticate(args) {
      const result = await strategy.authenticate(args)
      const user = result.user
      if (!user || !mfaEnabled()) return result
      if (user.collection !== 'users') return { user: null }
      if (user.role === 'agent') {
        return user._strategy === 'api-key' && strategy.name === 'users-api-key'
          ? result
          : { user: null }
      }
      const secret = staffKey(user.id)
      if (
        strategy.name === 'local-jwt' &&
        secret &&
        '_sid' in user &&
        typeof user._sid === 'string'
      ) {
        try {
          if (await enrolledSession(user.id, secret, user._sid)) return result
        } catch {
          payload.logger.error('M0-T15 staff session check unavailable')
        }
      }
      return { user: null }
    },
  }))
}

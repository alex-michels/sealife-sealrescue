// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Secret, TOTP } from 'otpauth'
import { getPayload } from 'payload'
import { expect, it, vi } from 'vitest'
import config from '@/payload.config'
import { consumeCode } from '@/auth/staffMfaState'

const uri = process.env.DATABASE_URI_TEST
const testDb =
  uri && uri === process.env.DATABASE_URI && /^\/[\w-]+_test$/.test(new URL(uri).pathname)

it.skipIf(!testDb)(
  'M0-T15 · verify login, reset and current session with real Payload and PostgreSQL',
  async () => {
    const payload = await getPayload({ config })
    const pool = payload.db.pool
    const created: number[] = []
    const secret = new Secret({ size: 20 }).base32
    const password = randomUUID()
    const auth = async (Authorization: string) =>
      (await payload.auth({ headers: new Headers({ Authorization }) })).user
    const key = randomUUID()
    const serviceKey = randomUUID()
    await pool.query(await readFile('docs/migrations/M0-T15-staff-mfa.sql', 'utf8'))
    try {
      vi.stubEnv('STAFF_MFA_POLICY', undefined)
      vi.stubEnv('STAFF_MFA_REQUIRED', '')
      vi.stubEnv('STAFF_MFA_KEYS', '')
      const create = async (role: 'admin' | 'agent', apiKey: string) => {
        const user = await payload.create({
          collection: 'users',
          data: {
            email: randomUUID() + '@test.local',
            password,
            role,
            enableAPIKey: true,
            apiKey,
          },
        })
        created.push(user.id)
        return user
      }
      const admin = await create('admin', key)
      const agent = await create('agent', serviceKey)
      const data = { email: admin.email, password }
      const login = (otp?: string) =>
        payload.login({ collection: 'users', data, req: { data: { otp } } })
      const before = await login()
      expect(await auth('JWT ' + before.token)).toMatchObject({ id: admin.id })
      expect(await auth('users API-Key ' + key)).toMatchObject({ id: admin.id })

      vi.stubEnv('STAFF_MFA_POLICY', 'required')
      vi.stubEnv('STAFF_MFA_REQUIRED', '1')
      vi.stubEnv('STAFF_MFA_KEYS', JSON.stringify([{ id: admin.id, secret }]))
      expect(await auth('JWT ' + before.token)).toBeNull()
      expect(await auth('users API-Key ' + key)).toBeNull()
      expect(await auth('users API-Key ' + serviceKey)).toMatchObject({
        id: agent.id,
        role: 'agent',
      })
      await expect(
        payload.login({ collection: 'users', data: { email: agent.email, password } }),
      ).rejects.toThrow()
      await expect(login()).rejects.toThrow()
      expect(
        (
          await pool.query('SELECT failures FROM staff_auth.second_factor WHERE user_id=$1', [
            admin.id,
          ])
        ).rows[0].failures,
      ).toBe(1)

      const code = new TOTP({ secret }).generate()
      const result = await login(code)
      expect(await auth('JWT ' + result.token)).toMatchObject({ id: admin.id })
      await expect(login(code)).rejects.toThrow()
      // A replacement credentials file loses both fields at once. The service policy remains.
      vi.stubEnv('STAFF_MFA_KEYS', undefined)
      vi.stubEnv('STAFF_MFA_REQUIRED', undefined)
      await expect(login()).rejects.toThrow()
      expect(await auth('JWT ' + result.token)).toBeNull()
      expect(await auth('JWT ' + before.token)).toBeNull()
      expect(await auth('users API-Key ' + key)).toBeNull()
      expect(await auth('users API-Key ' + serviceKey)).toMatchObject({
        id: agent.id,
        role: 'agent',
      })
      vi.stubEnv('STAFF_MFA_REQUIRED', '1')
      vi.stubEnv('STAFF_MFA_KEYS', 'malformed')
      expect(await auth('JWT ' + result.token)).toBeNull()
      const replacement = new Secret({ size: 20 }).base32
      vi.stubEnv('STAFF_MFA_KEYS', JSON.stringify([{ id: admin.id, secret: replacement }]))
      expect(await auth('JWT ' + result.token)).toBeNull()

      const token = await payload.forgotPassword({
        collection: 'users',
        data: { email: admin.email },
        disableEmail: true,
      })
      if (!token) throw new Error('test token was not issued')
      const reset = (otp?: string) =>
        payload.resetPassword({
          overrideAccess: false,
          collection: 'users',
          data: { token, password: randomUUID() },
          req: { data: { otp } },
        })
      await expect(reset()).rejects.toThrow()
      const updated = await reset(new TOTP({ secret: replacement }).generate())
      expect(await auth('JWT ' + updated.token)).toMatchObject({ id: admin.id })

      // Independent row for a PostgreSQL race. Never alter other accounts' state.
      const raceCode = new TOTP({ secret }).generate()
      const attempts = await Promise.all(
        [1, 2].map(() => consumeCode(agent.id, secret, raceCode, randomUUID())),
      )
      expect(attempts.sort()).toEqual([false, true])
      for (let i = 0; i < 5; i++) await consumeCode(agent.id, secret, 'invalid', randomUUID())
      expect(
        (
          await pool.query('SELECT failures FROM staff_auth.second_factor WHERE user_id=$1', [
            agent.id,
          ])
        ).rows[0].failures,
      ).toBe(5)
    } finally {
      vi.unstubAllEnvs()
      await pool.query('DELETE FROM staff_auth.second_factor WHERE user_id=ANY($1)', [created])
      for (const id of created) await payload.delete({ collection: 'users', id })
      await payload.db.destroy?.()
    }
  },
  150_000,
)

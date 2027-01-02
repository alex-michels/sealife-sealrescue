import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { Secret, TOTP } from 'otpauth'
import { test, expect } from '@playwright/test'
import { getPayload } from 'payload'
import config from '../../src/payload.config'

test.use({ trace: 'off', screenshot: 'off', video: 'off' })

const standalone = process.env.PLAYWRIGHT_STANDALONE_DIR
async function localAddress() {
  const probe = createServer()
  probe.listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const address = probe.address()
  const closed = once(probe, 'close')
  probe.close()
  await closed
  if (!address || typeof address === 'string') throw new Error('No test port')
  return address
}

test('M0-T15 · isolated staff login, dashboard and token refresh on the release artifact', async ({
  page,
}) => {
  test.skip(!standalone, 'Requires a standalone build and disposable local Postgres')
  test.setTimeout(150_000)
  const uri = process.env.DATABASE_URI
  if (
    !uri ||
    uri !== process.env.DATABASE_URI_TEST ||
    !/^postgres(?:ql)?:\/\/[^/]+@(localhost|127\.0\.0\.1):\d+\/[a-z0-9_]+_test$/.test(uri)
  ) {
    throw new Error('Dedicated local test database required')
  }
  const { port } = await localAddress()
  const origin = 'http://127.0.0.1:' + port
  const payload = await getPayload({ config })
  await payload.db.pool.query(await readFile('docs/migrations/M0-T15-staff-mfa.sql', 'utf8'))
  const email = randomUUID() + '@test.local'
  const password = randomUUID()
  const secret = new Secret({ size: 20 }).base32
  const admin = await payload.create({
    collection: 'users',
    data: { email, password, role: 'admin' },
  })
  const server = spawn(process.execPath, ['server.js'], {
    cwd: standalone,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore'],
    env: {
      ...process.env,
      NODE_OPTIONS: '--no-deprecation',
      HOSTNAME: '127.0.0.1',
      PORT: String(port),
      SERVER_URL: origin,
      STAFF_MFA_POLICY: 'required',
      STAFF_MFA_REQUIRED: '1',
      STAFF_MFA_KEYS: JSON.stringify([{ id: admin.id, secret }]),
    },
  })
  try {
    let ready = false
    server.stdout.on('data', (chunk) => {
      if (/Ready in/i.test(String(chunk))) ready = true
    })
    await expect.poll(() => ready && server.exitCode === null, { timeout: 60_000 }).toBe(true)
    const endpoint = origin + '/api/users/login'
    const denied = await page.request.post(endpoint, { data: { email, password } })
    expect(denied.status()).toBe(401)
    await page.goto(origin + '/admin/login?redirect=https%3A%2F%2Fexternal.invalid')
    await page.locator('#staff-email').fill(email)
    await page.locator('#staff-password').fill(password)
    const code = new TOTP({ secret }).generate()
    await page.locator('#staff-code').fill(code)
    const response = page.waitForResponse(endpoint)
    await page.getByRole('button', { name: /sign in to payload|вход в payload/i }).click()
    expect((await response).status()).toBe(200)
    await expect(page).toHaveURL(origin + '/admin')
    await expect(page.locator('span[title="Dashboard"]')).toBeVisible()
    // Use real browser same-origin requests. Payload checks Origin / Sec-Fetch-Site for cookies.
    const me = () =>
      page.evaluate(async () => {
        const res = await fetch('/api/users/me?depth=0', { cache: 'no-store' })
        const json = (await res.json()) as { user?: { id: number } | null }
        return json.user?.id ?? null
      })
    expect(await me()).toBe(admin.id)
    const refreshed = await page.evaluate(
      async () => (await fetch('/api/users/refresh-token', { method: 'POST' })).status,
    )
    expect(refreshed).toBe(200)
    expect(await me()).toBe(admin.id)
    expect(
      (await page.request.post(endpoint, { data: { email, password, otp: code } })).status(),
    ).toBe(401)
    await page.goto(origin + '/admin/reset/test-only')
    await expect(page.locator('#staff-code')).toBeVisible()
    await expect(page.locator('#staff-password')).toHaveAttribute('autocomplete', 'new-password')
  } finally {
    if (server.exitCode === null) {
      const stopped = once(server, 'exit')
      server.kill('SIGTERM')
      await stopped
    }
    await payload.db.pool.query('DELETE FROM staff_auth.second_factor WHERE user_id=$1', [admin.id])
    await payload.delete({ collection: 'users', id: admin.id })
  }
})

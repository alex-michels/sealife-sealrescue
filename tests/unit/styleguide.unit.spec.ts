import { afterEach, expect, it, vi } from 'vitest'
import { canViewStyleguide } from '@/app/(frontend)/[site]/[locale]/styleguide/access'

afterEach(() => vi.unstubAllEnvs())

it('MOCK-05 keeps the reference private even for a forged loopback Host in production', () => {
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('PLAYWRIGHT_STYLEGUIDE', '')
  expect(canViewStyleguide('localhost:3000')).toBe(false)
  expect(canViewStyleguide('sealrescue.info')).toBe(false)
  vi.stubEnv('PLAYWRIGHT_STYLEGUIDE', '1')
  for (const host of ['localhost:3000', '127.0.0.1:3000', '[::1]']) {
    expect(canViewStyleguide(host)).toBe(true)
  }
  for (const host of ['localhost.example.org', 'sealife.info', null]) {
    expect(canViewStyleguide(host)).toBe(false)
  }
  vi.stubEnv('NODE_ENV', 'development')
  vi.stubEnv('PLAYWRIGHT_STYLEGUIDE', '')
  expect(canViewStyleguide('localhost:3000')).toBe(true)
})

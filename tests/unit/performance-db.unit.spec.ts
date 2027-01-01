import { describe, expect, it } from 'vitest'
import { requireTestDatabase } from '../performance/database'
describe('QA-03 performance target', () => {
  it('only seeds matching, dedicated loopback test databases', () => {
    const local = 'postgres://localhost:5432/sealife_test'
    requireTestDatabase(local, local)
    expect(() => requireTestDatabase(local)).toThrow()
    expect(() => requireTestDatabase(local, local + '2')).toThrow()
    for (const url of [
      'postgres://localhost/live',
      'postgres://example.org/live_test',
      local + '?host=example.org',
      'https://localhost/a_test',
    ]) {
      expect(() => requireTestDatabase(url, url)).toThrow()
    }
  })
})

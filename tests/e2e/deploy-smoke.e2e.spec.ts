import { test, expect } from '@playwright/test'
import { smoke, targets } from '../../scripts/deploy-smoke.mjs'

test('QA-38 checks the public HTML, game, DE 404 and API headers on the local server', async () => {
  test.setTimeout(120_000)
  const seen = new Set<string>()
  const local: typeof fetch = (input, init) => {
    const { pathname, search } = new URL(String(input))
    const url = new URL('http://localhost:3000')
    url.pathname = pathname
    url.search = search
    seen.add(url.href)
    return fetch(url, init)
  }

  // The standalone CI database is schema-only. Never seed or mutate it from this probe.
  await smoke(targets('https://sealife.info'), true, { request: local, warn: () => {} })
  expect(seen).toContain('http://localhost:3000/de/privacy?site=sealrescue')
  expect(seen).toContain('http://localhost:3000/de/articles')
  expect(seen).toContain('http://localhost:3000/games/seal-hunt-v1/index.html')
})

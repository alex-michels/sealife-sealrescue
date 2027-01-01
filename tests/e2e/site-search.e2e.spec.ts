import { test, expect } from '@playwright/test'

const base = 'http://localhost:3000'

test('M4-T06 · search stays off without the local service, and DE has no content search', async ({
  page,
  request,
}) => {
  expect((await request.get(base + '/de/search')).status()).toBe(404)
  if (process.env.SEARCH_QUERY_KEY && process.env.SEARCH_PORT) return
  const answer = await request.post(base + '/api/site-search', {
    data: { site: 'sealife', locale: 'ru', q: 'тюлень', page: 1 },
  })
  expect(answer.status()).toBe(404)
  for (const site of ['sealife', 'sealrescue']) {
    await page.goto(base + '/en?site=' + site)
    await expect(page.locator('header a[href$="/search"]')).toHaveCount(0)
    expect((await request.get(base + '/ru/search?site=' + site)).status()).toBe(404)
  }
})

import { test, expect } from '@playwright/test'

test('M3-T08 · unreviewed launch hides support on all hosts and keeps external providers off the page', async ({
  page,
  request,
}) => {
  const origin = 'http://localhost:3000'
  const external: string[] = []
  page.on('request', (req) => {
    const host = new URL(req.url()).hostname
    if (
      /(boosty\.to|vk\.com|t\.me|yookassa\.ru|patreon\.com|buymeacoffee\.com|ko-fi\.com)$/.test(
        host,
      )
    )
      external.push(host)
  })
  for (const lang of ['en', 'ru']) {
    await page.goto(origin + '/' + lang)
    await expect(page.locator('a[href$="/support"]')).toHaveCount(0)
    for (const site of ['sealife', 'sealrescue'])
      expect((await request.get(origin + '/' + lang + '/support?site=' + site)).status()).toBe(404)
  }
  expect((await request.get(origin + '/de/support')).status()).toBe(404)
  expect(external).toEqual([])
})

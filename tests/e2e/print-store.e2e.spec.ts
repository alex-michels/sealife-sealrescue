import { expect, test } from '@playwright/test'

test('M4-T03 · the disabled store is absent from both sites and makes no merchant requests', async ({
  request,
  page,
}) => {
  const origin = 'http://localhost:3000'
  const merchantRequests: string[] = []
  page.on('request', (req) => {
    if (new URL(req.url()).hostname.endsWith('.printify.me')) merchantRequests.push(req.method())
  })
  for (const locale of ['ru', 'en']) {
    await page.goto(origin + '/' + locale)
    await expect(page.locator('a[href*="/shop/"],a[href*=".printify.me"]')).toHaveCount(0)
    for (const site of ['sealife', 'sealrescue']) {
      const res = await request.get(origin + '/' + locale + '/shop/tide-window?site=' + site)
      expect(res.status()).toBe(404)
    }
  }
  expect((await request.get(origin + '/de/shop/tide-window')).status()).toBe(404)
  expect(merchantRequests).toEqual([])
})

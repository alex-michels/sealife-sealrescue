import { expect, test } from '@playwright/test'

const base = 'http://localhost:3000'
const endpoint = base + '/api/consent-events/record'
test.skip(!process.env.NEXT_PUBLIC_PLAUSIBLE_SRC, 'Consent banner is disabled')

test('EU-08 · record only explicit choices, no credentials or referrer, on either site', async ({
  page,
  request,
}) => {
  const events: string[] = []
  await page.route(process.env.NEXT_PUBLIC_PLAUSIBLE_SRC + '**', (route) =>
    route.fulfill({ contentType: 'application/javascript', body: '/* local test */' }),
  )
  page.on('request', (req) => {
    if (req.url() === endpoint) events.push(req.method())
  })
  await page.goto(base + '/ru?site=sealrescue')
  const banner = page.locator('.consent-banner')
  await expect(banner).toBeVisible()
  expect(events).toHaveLength(0)
  const pending = page.waitForResponse(endpoint)
  await banner.getByRole('button').last().click()
  const response = await pending
  expect(response.status()).toBe(204)
  const sent = response.request()
  expect(sent.postDataJSON()).toEqual({
    revision: 1,
    site: 'sealrescue',
    language: 'ru',
    decision: 'granted',
    method: 'banner',
    purpose: 'analytics',
  })
  expect(await sent.headerValue('referer')).toBeNull()
  expect(await sent.headerValue('cookie')).toBeNull()
  await expect(banner).toBeHidden()
  expect([401, 403]).toContain((await request.get(base + '/api/consent-events')).status())
  expect([401, 403]).toContain(
    (await request.post(base + '/api/consent-events', { data: sent.postDataJSON() })).status(),
  )
  expect(events).toEqual(['POST'])
})

test('EU-08 · missing audit acknowledgement cannot start tracking or block rejection', async ({
  page,
}) => {
  await page.route(endpoint, (route) => route.fulfill({ status: 503 }))
  const trackers: string[] = []
  await page.route(process.env.NEXT_PUBLIC_PLAUSIBLE_SRC + '**', (route) => {
    trackers.push(route.request().url())
    return route.abort()
  })
  await page.goto(base + '/en')
  const banner = page.locator('.consent-banner')
  await banner.getByRole('button', { name: 'Accept' }).click()
  await expect(banner.getByRole('alert')).toBeVisible()
  expect(trackers).toHaveLength(0)
  await banner.getByRole('button', { name: 'Decline' }).click()
  await expect(banner).toBeHidden()
  expect((await page.context().cookies(base)).find((c) => c.name === 'sl-consent')?.value).toBe(
    'denied.v1',
  )
  await page.goto(base + '/en/cookies')
  const memory = page.getByRole('checkbox', { name: /Remember my reactions/ })
  await memory.click()
  await expect(page.locator('main').getByRole('alert')).toContainText('Could not save your choice')
  await expect(memory).not.toBeChecked()
  expect(trackers).toHaveLength(0)
})

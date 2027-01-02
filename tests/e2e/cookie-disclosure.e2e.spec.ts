import { expect, test } from '@playwright/test'

const base = 'http://localhost:3000'
const src = process.env.NEXT_PUBLIC_PLAUSIBLE_SRC?.trim()
const log = base + '/api/consent-events/record'

// Run with the release configuration (empty script) and CI's intercepted analytics fixture.
for (const site of ['sealife', 'sealrescue']) {
  for (const locale of ['en', 'ru', 'de']) {
    test(`M0-T13 · ${site} ${locale} never reuses a grant from the old analytics notice`, async ({
      page,
      context,
    }) => {
      const network: string[] = []
      const ru = locale === 'ru'
      if (src)
        await page.route(src + '**', (r) => {
          network.push('analytics')
          return r.abort()
        })
      await page.route(log, (r) => {
        network.push('choice')
        return r.abort()
      })
      await context.addCookies([{ name: 'sl-consent', value: 'granted.v1', url: base }])
      await page.goto(`${base}/${locale}/cookies?site=${site}`)
      await expect(page.locator('html')).toHaveAttribute('data-site', site)
      const main = page.getByRole('main')
      const enable = main.getByRole('button', {
        name: ru ? 'Включить аналитику' : 'Enable analytics',
      })
      if (src) {
        await expect(page.locator('.consent-banner')).toContainText(ru ? 'IP-адрес' : 'IP address')
        await expect(main).toContainText(ru ? 'сведения о браузере' : 'browser information')
        await expect(main).toContainText('sl-consent')
        await expect(enable).toBeEnabled()
      } else {
        await expect(page.locator('.consent-banner')).toHaveCount(0)
        await expect(main).toContainText(ru ? 'аналитика отключена' : 'Analytics is off')
        await expect(enable).toBeDisabled()
        await expect(
          main.getByRole('button', { name: ru ? 'Отключить аналитику' : 'Disable analytics' }),
        ).toBeDisabled()
      }
      await expect(page.locator('script#plausible')).toHaveCount(0)
      expect(network).toEqual([])
      expect((await context.cookies(base)).find((c) => c.name === 'sl-consent')?.value).toBe(
        'granted.v1',
      )
    })
  }
}

test('M0-T13 · a prior refusal is respected without a second prompt or a new cookie', async ({
  page,
  context,
}) => {
  await context.addCookies([{ name: 'sl-consent', value: 'denied.v1', url: base }])
  await page.goto(base + '/en/cookies')
  if (src) await expect(page.getByText('analytics disabled')).toBeVisible()
  await expect(page.locator('.consent-banner, script#plausible')).toHaveCount(0)
  expect((await context.cookies(base)).find((c) => c.name === 'sl-consent')?.value).toBe(
    'denied.v1',
  )
})

test('M0-T13 · withdrawal stays available even in a build without analytics', async ({
  page,
  context,
}) => {
  const events: unknown[] = []
  if (src)
    await page.route(src + '**', (r) =>
      r.fulfill({ contentType: 'application/javascript', body: '/* test */' }),
    )
  await page.route(log, (r) => {
    events.push(r.request().postDataJSON())
    return r.fulfill({ status: 204 })
  })
  await context.addCookies([{ name: 'sl-consent', value: 'granted.v2', url: base }])
  await page.goto(base + '/en/cookies')
  const main = page.getByRole('main')
  if (src) await expect(page.getByText('analytics enabled')).toBeVisible()
  else {
    await expect(main).toContainText('Your previous permission is still saved')
    await expect(main).not.toContainText('analytics enabled')
    await expect(page.locator('script#plausible')).toHaveCount(0)
  }
  await main.getByRole('button', { name: 'Disable analytics' }).click()
  await expect
    .poll(async () => (await context.cookies(base)).find((c) => c.name === 'sl-consent')?.value)
    .toBe('denied.v2')
  await expect
    .poll(() => events)
    .toEqual([
      expect.objectContaining({ purpose: 'analytics', decision: 'withdrawn', revision: 2 }),
    ])
  await expect(page.locator('script#plausible')).toHaveCount(0)
})

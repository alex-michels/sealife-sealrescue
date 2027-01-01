import { test, expect } from '@playwright/test'

const base = 'http://localhost:3000'
const game = base + '/games/quiet-cove-v1/index.html?lang=en'

test.describe('M4-T05 · Quiet Cove', () => {
  test.use({ viewport: { width: 320, height: 780 }, reducedMotion: 'reduce' })
  for (const [lang, title] of [
    ['ru', 'Тихая бухта'],
    ['en', 'Quiet Cove'],
  ] as const) {
    test(
      lang + ' · linked from games, responsive, translated and playable by keyboard',
      async ({ page }) => {
        const issues: string[] = []
        page.on('pageerror', (err) => issues.push(err.message))
        await page.goto(base + '/' + lang + '/games')
        await page.getByRole('link', { name: new RegExp(title) }).click()
        await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible()
        await expect(page.locator('link[rel=canonical]')).toHaveAttribute(
          'href',
          'https://sealife.info/' + lang + '/quiet-cove',
        )
        await expect(page.locator('link[hreflang=de]')).toHaveCount(0)
        const player = page.locator('iframe[title="' + title + '"]')
        await player.scrollIntoViewIfNeeded()
        const frame = player.contentFrame()
        await expect(frame.locator('html')).toHaveAttribute('lang', lang)
        await expect(frame.locator('#bay[data-ready=true] canvas')).toBeVisible()
        const path = frame.locator('#path')
        await path.focus()
        await page.keyboard.press('Enter')
        await expect(path).toContainText('1/3')
        await page.keyboard.press('Escape')
        await expect(frame.locator('#overlay')).toBeVisible()
        await page.keyboard.press('Enter')
        await expect(frame.locator('#overlay')).toBeHidden()
        expect(
          await frame.locator('html').evaluate((node) => node.scrollWidth <= node.clientWidth),
        ).toBe(true)
        expect(
          await page.locator('html').evaluate((node) => node.scrollWidth <= node.clientWidth),
        ).toBe(true)
        expect(issues).toEqual([])
      },
    )
  }
  test('pause, idle arrival, full colony, reset and no client persistence', async ({ page }) => {
    test.setTimeout(90_000)
    await page.clock.install()
    await page.goto(game)
    await expect(page.locator('#bay')).toHaveAttribute('data-ready', 'true')
    const count = page.locator('#count')
    await expect(count).toHaveText('0 / 9')
    await page.locator('#path').click()
    await page.locator('#pause').click()
    await page.clock.runFor(14000)
    await expect(count).toHaveText('0 / 9')
    await page.locator('#resume').click()
    await page.clock.runFor(14000)
    await expect(count).toHaveText('1 / 9')
    // Time advances through the actual timer and projects use the same DOM actions as pointer input.
    await page.clock.runFor(11000)
    await page.locator('#help').evaluate((node) => {
      for (let i = 0; i < 500; i++) (node as HTMLButtonElement).click()
    })
    for (const id of ['path', 'sign', 'lookout']) {
      const button = page.locator('#' + id)
      for (let i = 0; i < (id === 'path' ? 2 : 3); i++) {
        if ((await button.getAttribute('aria-disabled')) === 'true') await page.clock.runFor(35000)
        await button.click()
      }
      await expect(button).toContainText('3/3')
    }
    await page.clock.runFor(62000)
    await expect(count).toHaveText('9 / 9')
    await page.getByRole('button', { name: 'Play again' }).click()
    await expect(count).toHaveText('0 / 9')
    await expect(page.locator('#path')).toContainText('0/3')
    expect(
      await page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie]),
    ).toEqual([0, 0, ''])
  })
  test('a failed renderer leaves playable controls, navigation and both languages', async ({
    page,
  }) => {
    await page.route('**/vendor/phaser.esm.js', (route) => route.abort())
    await page.goto(game)
    await expect(page.locator('#loading')).toContainText('unavailable')
    await page.locator('#path').click()
    await expect(page.locator('#path')).toContainText('1/3')
    await expect(page.locator('#legal a')).toHaveCount(4)
    await page.getByRole('link', { name: 'RU', exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru')
    await expect(page.locator('#legal a').first()).toHaveAttribute('href', '/ru/legal-notice')
  })
  test('sitemap is bilingual, no German or rescue content route', async ({ request }) => {
    const xml = await (await request.get(base + '/sitemap.xml')).text()
    for (const lang of ['ru', 'en'])
      expect(xml).toContain('https://sealife.info/' + lang + '/quiet-cove')
    expect(xml).not.toContain('/de/quiet-cove')
    for (const path of ['/en/quiet-cove?site=sealrescue', '/de/quiet-cove'])
      expect((await request.get(base + path)).status()).toBe(404)
  })
})

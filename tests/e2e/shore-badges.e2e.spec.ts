import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { shore, spots } from '@/content/shoreBadges'

const base = 'http://localhost:3000'

test.describe('M1-T26 · SeaLife discoveries', () => {
  test.use({ viewport: { width: 320, height: 720 }, reducedMotion: 'reduce', hasTouch: true })

  for (const locale of ['en', 'ru'] as const) {
    test(`${locale} · find the set, save a badge and start fresh on reload`, async ({ page }) => {
      const t = shore[locale]
      const url = base + '/' + locale
      await page.goto(url)
      const main = page.getByRole('main')
      const downloads = main.locator('a[download]')
      await expect(downloads).toHaveCount(0)
      for (const [index, spot] of spots.entries()) {
        const button = main.getByRole('button', { name: t[spot].action, exact: true })
        const panel = main.locator('#shore-' + spot)
        await expect(button).toHaveAttribute('aria-expanded', 'false')
        if (locale === 'en') {
          await button.focus()
          await button.press('Enter')
          await expect(button).toBeFocused()
        } else {
          await button.evaluate((element) => element.scrollIntoView({ block: 'center' }))
          await button.tap()
        }
        await expect(button).toHaveAttribute('aria-expanded', 'true')
        await expect(panel).toBeVisible()
        await expect(panel.getByText(t[spot].story)).toBeVisible()
        await expect(panel).toContainText(`${index + 1} / 3`)
        const next = spots[index + 1]
        await expect(panel).toContainText(next ? t[next].clue : t.complete)
        await panel.locator('img').scrollIntoViewIfNeeded()
        await expect(panel.locator('img')).toHaveJSProperty('naturalWidth', 640)
        await expect(downloads).toHaveCount(index + 1)
        if (!index) {
          await button.press('Space')
          await expect(panel).toBeHidden()
          await expect(downloads).toHaveCount(0)
          await button.press('Space')
          await expect(panel).toContainText('1 / 3')
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          320,
        )
      }
      const link = main.locator('#shore-light a[download]')
      const pending = page.waitForEvent('download')
      await link.press('Enter')
      const download = await pending
      expect(download.suggestedFilename()).toBe(`sealife-light-${locale}.svg`)
      const svg = await readFile(await download.path(), 'utf8')
      expect(svg).toContain(t.light.title)
      expect(svg).toContain('03 / 03')
      await expect(page).toHaveURL(url)
      await page.reload()
      await expect(main.getByRole('button', { name: t.light.action })).toHaveAttribute(
        'aria-expanded',
        'false',
      )
      await expect(downloads).toHaveCount(0)
    })
  }

  test('the rescue homepage stays free of the hunt', async ({ page }) => {
    await page.goto(base + '/ru?site=sealrescue')
    await expect(page.locator('html')).toHaveAttribute('data-site', 'sealrescue')
    await expect(page.locator('[aria-controls^="shore-"], [id^="shore-"]')).toHaveCount(0)
  })

  test('without JS the home keeps its static decoration and no dead controls', async ({
    browser,
  }) => {
    const page = await browser.newPage({ javaScriptEnabled: false })
    try {
      await page.goto(base + '/en')
      await expect(page.locator('main .seal-mascot')).toBeVisible()
      await expect(page.locator('[aria-controls^="shore-"], main a[download]')).toHaveCount(0)
    } finally {
      await page.close()
    }
  })
})

import { expect, test, type Page } from '@playwright/test'
import { t } from '../../src/i18n/ui'

const origin = 'http://localhost:3000'
const viewports = [
  { width: 1280, height: 720 },
  { width: 390, height: 844 },
]
const paths = { home: '', styleguide: '/styleguide', missing: '/qa27-missing-page' }

async function waitForAssets(page: Page) {
  const fonts = await page.evaluate(async () => {
    const styles = getComputedStyle(document.documentElement)
    const families = ['--ff-body', '--ff-display', '--ff-mono']
    const loaded = await Promise.all(
      families.map(async (token) => {
        const family = styles.getPropertyValue(token).split(',')[0].trim()
        if (!family) return false
        // Explicitly load both subsets. fonts.ready also resolves when a font has failed.
        for (const sample of ['Seal', 'Тюлень']) {
          const faces = await document.fonts.load('16px ' + family, sample)
          if (!faces.length || faces.some((face) => face.status !== 'loaded')) return false
        }
        return true
      }),
    )
    await document.fonts.ready
    await Promise.all(Array.from(document.images, (image) => image.decode()))
    return loaded
  })
  expect(fonts, 'Onest, Unbounded and JetBrains Mono in Latin and Cyrillic').toEqual([
    true,
    true,
    true,
  ])
}

for (const viewport of viewports) {
  test.describe('QA-27 at ' + viewport.width, () => {
    test.use({ viewport })

    for (const site of ['sealife', 'sealrescue'] as const) {
      for (const locale of ['en', 'ru'] as const) {
        for (const [view, suffix] of Object.entries(paths)) {
          test([site, locale, view].join(' '), async ({ page, context }) => {
            await context.addCookies([{ name: 'sl-consent', value: 'denied.v1', url: origin }])
            await context.route(
              (url) => /^https?:$/.test(url.protocol) && url.origin !== origin,
              (route) => route.abort(),
            )
            const url = origin + '/' + locale + suffix + '?site=' + site
            const response = await page.goto(url)
            expect(response?.status()).toBe(view === 'missing' ? 404 : 200)
            const previous = response?.request().redirectedFrom()
            // Remote Chromium may issue an internal 307 for the same loopback URL.
            if (previous) {
              expect(previous.url()).toBe(url)
              expect((await previous.response())?.status()).toBe(307)
              expect(previous.redirectedFrom()).toBeNull()
            }
            expect(response?.url()).toBe(url)
            await expect(page).toHaveURL(url)
            expect(await page.evaluate(() => navigator.platform)).toBe('Linux x86_64')
            await expect(page.locator('html')).toHaveAttribute('lang', locale)
            await expect(page.locator('html')).toHaveAttribute('data-site', site)
            const main = page.getByRole('main')
            const title = main.getByRole('heading', { level: 1 })
            await expect(title).toBeVisible()

            if (view === 'styleguide') {
              await expect(title).toHaveText(locale === 'ru' ? 'Дизайн-система' : 'Design system')
              await expect(main.locator('section')).toHaveCount(7)
              for (const mode of ['sealife', 'sealrescue']) {
                await expect(main.locator('[data-site="' + mode + '"]')).toBeVisible()
              }
            } else if (view === 'missing') {
              await expect(title).toHaveText(t(locale, 'notFoundTitle'))
            } else if (site === 'sealife') {
              // Wait for both streamed sections and the three hydrated (but closed) discoveries.
              const tiles = main.locator('.bento > li[data-slot]')
              await expect(tiles).toHaveCount(6)
              await expect(tiles.getByText(t(locale, 'bentoOpen') + ' →')).toHaveCount(6)
              await expect(main.getByText(t(locale, 'empty'), { exact: true })).toBeVisible()
              await expect(
                main.locator('button[aria-controls^="shore-"][aria-expanded="false"]'),
              ).toHaveCount(3)
            } else {
              await expect(
                main.locator('section > a[href="/' + locale + '/rescue-centers"]'),
              ).toBeVisible()
            }

            await waitForAssets(page)
            await expect(page.locator('html')).toHaveJSProperty('scrollWidth', viewport.width)
            await expect(page.locator('.consent-banner')).toHaveCount(0)
            const year = page.locator('footer span').filter({ hasText: /^© \d{4}$/ })
            await expect(year).toBeVisible()
            const file = [site, locale, view, viewport.width].join('-') + '.png'
            await expect(page).toHaveScreenshot(file, { fullPage: true, mask: [year] })
          })
        }
      }
    }
  })
}

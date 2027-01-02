import { expect, test, type Page } from '@playwright/test'

// M1-T20. Measure the actual boxes after the site's own fonts have loaded.
const base = 'http://localhost:3000'

async function checkLayout(page: Page, width: number) {
  await page.setViewportSize({ width, height: 720 })
  const { overflow, targets, small } = await page.evaluate(async () => {
    await document.fonts.ready
    const root = document.documentElement
    const controls = Array.from(
      document.querySelectorAll<HTMLElement>(
        'header a, footer a, main a, button, select, textarea, input:not([type="hidden"])',
      ),
    ).filter((el) => el.getClientRects().length > 0)
    const small = controls.flatMap((control) => {
      // Inline prose is exempt. For checkboxes the wrapping label is also clickable.
      if (control.matches('p a') && getComputedStyle(control).display === 'inline') return []
      const target = control.matches('input[type="checkbox"]')
        ? (control.closest('label') ?? control)
        : control
      const { width, height } = target.getBoundingClientRect()
      if (width >= 24 && height >= 24) return []
      return [{ target: control.outerHTML.slice(0, 130), width, height }]
    })
    return { overflow: root.scrollWidth - root.clientWidth, targets: controls.length, small }
  })
  expect(targets).toBeGreaterThan(5)
  expect(overflow, 'Horizontal overflow at ' + width + 'px').toBe(0)
  expect(small, 'Targets below 24 × 24 at ' + width + 'px').toEqual([])
}

test.describe('M1-T20 responsive pages', () => {
  test.use({ viewport: { width: 320, height: 720 }, reducedMotion: 'reduce' })

  for (const site of ['sealife', 'sealrescue']) {
    for (const locale of ['ru', 'en']) {
      test(site + ' home in ' + locale, async ({ page }) => {
        await page.goto(base + '/' + locale + '?site=' + site)
        await expect(page.locator('html')).toHaveAttribute('data-site', site)
        const cards = page.locator('main .card-grid').first().locator(':scope > li')
        await expect(cards.nth(1)).toBeVisible()
        for (const width of [320, 390, 640, 820, 821, 1280]) {
          await checkLayout(page, width)
          const [first, second] = await cards.evaluateAll((items) =>
            items.slice(0, 2).map((el) => el.getBoundingClientRect().top),
          )
          if (width <= 820) expect(second).toBeGreaterThan(first)
          if (width >= 1280) expect(second).toBe(first)
          if (site === 'sealife') {
            const lines = await page.locator('header .wordmark, main h1').evaluateAll((names) =>
              names.map((name) => {
                const range = document.createRange()
                range.selectNodeContents(name)
                return range.getClientRects().length
              }),
            )
            expect(lines, 'Wordmarks at ' + width + 'px').toEqual([1, 1])
          }
        }
        // Under reduced motion a hover must not shift the card, even instantaneously.
        const card = cards.first().locator('a > :first-child')
        await card.hover()
        await expect(card).toHaveCSS('translate', 'none')
        expect(
          await page.evaluate(() =>
            document.getAnimations().some((a) => a.effect?.getTiming().iterations === Infinity),
          ),
        ).toBe(false)
        if (site === 'sealife') await expect(page.locator('h1')).toHaveCSS('animation-name', 'none')
      })
    }

    test(site + ' keyboard focus stays visible with consent undecided', async ({ page }) => {
      await page.goto(base + '/ru?site=' + site)
      if (process.env.NEXT_PUBLIC_PLAUSIBLE_SRC)
        await expect(page.locator('.consent-banner')).toBeVisible()
      await page.keyboard.press('Tab')
      await expect(page.getByRole('link', { name: 'Перейти к содержанию' })).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(page.locator('header a').first()).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(page.locator('header button')).toBeFocused()
      await expect(page.locator('header button')).toHaveCSS('outline-width', '2px')
      await page
        .getByRole('navigation', { name: 'Правовая информация' })
        .getByRole('link')
        .last()
        .focus()
      await page.keyboard.press('Tab')
      const toggle = page.locator('footer button')
      await expect(toggle).toBeFocused()
      await expect(toggle).toHaveCSS('outline-style', 'solid')
      await expect(toggle).toBeInViewport()
      expect(
        await toggle.evaluate((el) => {
          const { x, y, width, height } = el.getBoundingClientRect()
          return el.contains(document.elementFromPoint(x + width / 2, y + height / 2))
        }),
      ).toBe(true)
      await page.keyboard.press('Enter')
      await page.keyboard.press('Tab')
      await expect(page.locator('footer a[hreflang]').first()).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(toggle).toBeFocused()
    })
  }

  for (const path of [
    '/de/privacy',
    '/de/legal-notice?site=sealrescue',
    '/en/articles',
    '/ru/games',
    '/ru/rescue-centers?site=sealrescue',
    '/ru/rescue-quest?site=sealrescue',
    '/ru/report?site=sealrescue',
  ]) {
    test('narrow viewport ' + path, async ({ page }) => {
      const response = await page.goto(base + path)
      expect(response?.status()).toBe(200)
      await expect(page.locator('main h1')).toBeVisible()
      await checkLayout(page, 320)
    })
  }
})

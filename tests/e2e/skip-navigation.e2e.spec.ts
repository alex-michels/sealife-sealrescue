import { expect, test, type Locator, type Page } from '@playwright/test'

// EU-04. Use native keyboard events, including the Tab after the fragment jump.
async function languageOf(element: Locator) {
  return element.evaluate((el) => el.closest('[lang]')?.getAttribute('lang'))
}

async function skipNavigation(page: Page, locale: 'ru' | 'en') {
  const skip = page.getByRole('link', {
    name: locale === 'ru' ? 'Перейти к содержанию' : 'Skip to main content',
    exact: true,
  })
  await expect(skip).not.toBeInViewport()
  await page.keyboard.press('Tab')
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport({ ratio: 1 })
  await expect(skip).toHaveCSS('outline-style', 'solid')
  expect(await languageOf(skip)).toBe(locale)
  expect(
    await skip.evaluate((el) => {
      const { x, y, width, height } = el.getBoundingClientRect()
      return height >= 24 && el.contains(document.elementFromPoint(x + width / 2, y + height / 2))
    }),
  ).toBe(true)

  await page.keyboard.press('Enter')
  const main = page.getByRole('main')
  await expect(main).toBeFocused()
  await expect(main).toBeInViewport()
  await expect(skip).not.toBeInViewport()
  await page.keyboard.press('Tab')
  await expect(main.getByRole('link').first()).toBeFocused()
  return main
}

for (const site of ['sealife', 'sealrescue']) {
  for (const locale of ['ru', 'en'] as const) {
    test(`EU-04 · ${site} ${locale} skips the repeated navigation at 320px`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 })
      await page.goto(`http://localhost:3000/${locale}/legal-notice?site=${site}`)
      await expect(page.locator('html')).toHaveAttribute('data-site', site)
      await skipNavigation(page, locale)
    })
  }

  test(`EU-04 · ${site} German documents keep English controls and German links`, async ({
    page,
  }) => {
    await page.goto(`http://localhost:3000/de/legal-notice?site=${site}`)
    await expect(page.locator('html')).toHaveAttribute('data-site', site)
    await expect(page.locator('html')).toHaveAttribute('lang', 'de')
    const main = await skipNavigation(page, 'en')
    expect(await languageOf(main.getByRole('heading', { level: 1 }))).toBe('de')
    expect(await languageOf(main.getByRole('link').first())).toBe('en')
    expect(await languageOf(page.getByRole('banner'))).toBe('en')
    const footer = page.getByRole('contentinfo')
    expect(await languageOf(footer.getByRole('button', { name: /Language/ }))).toBe('en')
    expect(await languageOf(footer.getByRole('link', { name: 'Impressum' }))).toBe('de')
    if (process.env.NEXT_PUBLIC_PLAUSIBLE_SRC) {
      await expect(page.locator('.consent-banner')).toHaveAttribute('lang', 'en')
    }

    await page.goto(`http://localhost:3000/de/cookies?site=${site}`)
    expect(await languageOf(main.getByRole('heading', { level: 1 }))).toBe('en')
    expect(await languageOf(main.locator('section[lang="de"] h2'))).toBe('de')
  })
}

test.describe('EU-04 · without JavaScript', () => {
  test.use({ javaScriptEnabled: false, forcedColors: 'active' })
  test('the native jump works in forced colors', async ({ page }) => {
    await page.goto('http://localhost:3000/en/legal-notice?site=sealrescue')
    await skipNavigation(page, 'en')
  })
})

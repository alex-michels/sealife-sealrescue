import { expect, type Page } from '@playwright/test'

// Start observation before navigation. Asset checks run after the INP sample.
export function observeAssets(page: Page) {
  const fonts: string[] = []
  const unexpected: string[] = []
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (req.resourceType() === 'font') fonts.push(url.href)
    if (
      url.hostname === 'fonts.googleapis.com' ||
      url.hostname === 'fonts.gstatic.com' ||
      (/\/(?:games|phaser)(?:[./-]|$)/i.test(url.pathname) && req.resourceType() === 'script')
    )
      unexpected.push(url.href)
  })

  return async (lang: 'en' | 'ru') => {
    const mascot = page.locator('header svg.seal-mascot')
    await expect(mascot).toBeVisible()
    await expect(mascot).toHaveAttribute('width', '32')
    await expect(mascot).toHaveAttribute('height', '32')
    await expect(mascot).toHaveAttribute('aria-hidden', 'true')
    await expect(mascot.locator('image, script')).toHaveCount(0)

    const faces = await page.evaluate(
      async (sample) => {
        const css = getComputedStyle(document.documentElement)
        const found = []
        for (const token of ['--ff-display', '--ff-body', '--ff-mono']) {
          const name = css.getPropertyValue(token).trim().split(',')[0]
          if (!name) throw new Error('Missing font variable ' + token)
          const loaded = await document.fonts.load('400 16px ' + name, sample)
          if (!loaded.length || loaded.some((f) => f.status !== 'loaded')) {
            throw new Error('Missing font face for ' + token)
          }
          found.push(name)
        }
        return found
      },
      lang === 'ru' ? 'Тюлень' : 'Seal',
    )
    expect(new Set(faces).size).toBe(3)
    expect(fonts.length).toBeGreaterThanOrEqual(3)
    for (const resource of fonts) {
      expect(new URL(resource).origin).toBe(new URL(page.url()).origin)
      expect(new URL(resource).pathname).toMatch(/^\/_next\/static\/media\/[^/]+\.woff2$/)
    }
    expect(unexpected).toEqual([])
  }
}

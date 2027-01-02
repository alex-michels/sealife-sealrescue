import { expect, test } from '@playwright/test'

const base = 'http://localhost:3000'
for (const language of ['ru', 'en']) {
  test(
    'SH-10 · the direct game has four working local legal links in ' + language,
    async ({ page }) => {
      await page.goto(base + '/games/seal-hunt-v1/index.html?game=seal-the-hunter&lang=' + language)
      for (const path of ['legal-notice', 'privacy', 'cookies', 'terms']) {
        const link = page.locator('[data-legal="' + path + '"]')
        await expect(link).toBeVisible()
        await expect(link).toHaveAttribute('href', '/' + language + '/' + path)
        const response = await page.request.get(base + '/' + language + '/' + path)
        expect(response.status()).toBe(200)
        expect(response.url()).toBe(base + '/' + language + '/' + path)
        if (path === 'privacy') {
          const html = await response.text()
          for (const code of ['seal_hunt_sound', 'seal_hunt_lang', 'seal_hunt_player'])
            expect(html).toContain(code)
        }
      }
      const keys = await page.evaluate(() =>
        Object.keys(localStorage).filter((k) => k.startsWith('seal_hunt_')),
      )
      expect(keys).toEqual([])
      expect(
        (await page.context().cookies(base + '/api/leaderboard')).map((c) => c.name),
      ).not.toContain('seal_hunt_player')
    },
  )
}

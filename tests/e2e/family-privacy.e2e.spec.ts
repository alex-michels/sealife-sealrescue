import { expect, test, type Page } from '@playwright/test'
import { gameFrames } from '../../src/games/reviewedFrame'

const origin = 'http://localhost:3000'
const blockedFields = [
  'input:not([type=hidden],[type=radio],[type=checkbox],[type=range],[type=button],[type=submit],[readonly])',
  'textarea:not([readonly])',
  '[contenteditable=true]',
  '[role=textbox]:not([readonly])',
]

async function checkSurface(page: Page) {
  await expect(page.locator(blockedFields.join(','))).toHaveCount(0)
  for (const form of await page.locator('form').all()) {
    expect(await form.evaluate((node) => new URL((node as HTMLFormElement).action).origin)).toBe(
      origin,
    )
  }
  // Suppress no requests. The rendered surface must satisfy this without an ad blocker.
  const urls = await page.locator('iframe[src],script[src],img[src]').evaluateAll((nodes) =>
    nodes
      .map((node) => new URL(node.getAttribute('src')!, document.baseURI))
      .filter((u) => /^https?:$/.test(u.protocol))
      .map((u) => u.origin),
  )
  expect(urls.filter((url) => url !== origin)).toEqual([])
}

for (const locale of ['ru', 'en']) {
  test(
    'EU-05 · no personal input or third-party resources on play and discovery pages ' + locale,
    async ({ page }) => {
      const external = new Set<string>()
      page.on('request', (req) => {
        const target = new URL(req.url())
        if (/^https?:$/.test(target.protocol) && target.origin !== origin)
          external.add(target.origin)
      })
      for (const path of [
        'games',
        'quizzes',
        'generators',
        'daily',
        'rescue-quest?site=sealrescue',
      ]) {
        const response = await page.goto(origin + '/' + locale + '/' + path)
        expect(response?.status(), path).toBe(200)
        await expect(page.locator('main h1')).toBeVisible()
        await checkSurface(page)
      }
      expect([...external]).toEqual([])
    },
  )
}

for (const [game, frame] of gameFrames) {
  test(
    'EU-05 · game is self-contained and cannot deliver external forms or advertising ' + game,
    async ({ page }) => {
      const response = await page.goto(origin + frame + '?lang=en')
      expect(response?.status()).toBe(200)
      const policy = response?.headers()['content-security-policy']
      for (const rule of [
        "form-action 'none'",
        "connect-src 'self'",
        "frame-src 'none'",
        "script-src 'self'",
      ]) {
        expect(policy?.split(';').map((s) => s.trim())).toContain(rule)
      }
      await expect(page.locator('body')).toBeVisible()
      await checkSurface(page)
    },
  )
}

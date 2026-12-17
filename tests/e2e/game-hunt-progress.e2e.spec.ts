import { expect, test } from '@playwright/test'

const game = 'http://localhost:3000/games/seal-hunt-v1/index.html?game=seal-the-hunter'
const season = '2027-W01'
const player = { alias: 'Selkie Narwhal', parts: { pref: 2, noun: 4 }, suffix: 0 }
const rival = { rank: 2, alias: 'Walrus', parts: { noun: 1 }, suffix: 0, score: 45 }
const top = [
  { rank: 1, alias: 'Seal', parts: { noun: 0 }, suffix: 0, score: 48 },
  rival,
  { rank: 3, ...player, score: 42 },
]

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' })

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-05T12:00:00Z'))
  await page.route('**/api/game-config?*', (route) => route.fulfill({ json: { standalone: true } }))
  await page.route('**/api/leaderboard?*', (route) =>
    route.fulfill({
      json: {
        season,
        resetAt: '2027-01-11T00:00:00Z',
        page: 1,
        hasMore: false,
        total: top.length,
        top,
        player,
        personalBest: 42,
        rank: 3,
        percentile: 100,
        rival,
      },
    }),
  )
  await page.route('**/api/leaderboard/start?*', (route) =>
    route.fulfill({ json: { season, token: 'test-play-ticket', seed: 1, parts: player.parts } }),
  )
})

test('SH-17 · weekly title, pinned rival and restoring the nearest target', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto(game + '&lang=en')
  const play = page.locator('#btnAgain')
  const strip = page.locator('#targetStrip')
  const target = strip.locator('#targetText')
  await expect(page.locator('#record')).toContainText('42')
  await expect(play).toBeInViewport({ ratio: 0.99 })
  await page.locator('#profile').click()
  await expect(page.locator('#tiers li')).toHaveCount(6)
  await expect(page.locator('#tiers li[aria-current]')).toContainText('25')
  await expect(page.locator('#titleLevel')).toContainText('42')
  await expect(page.locator('#nextLevel')).toContainText('8')
  await page.keyboard.press('Escape')

  // The nearest rival requires 46. Pin the leader instead to prove the choice took effect.
  await expect(target).toContainText('46')
  await page.locator('#ranks').click()
  await expect(page.locator('#board .lb-row.me')).toHaveCount(1)
  await expect(page.locator('#board .lb-row.me .lb-pick')).toHaveCount(0)
  const leader = page.locator('#board .lb-row').first().locator('.lb-pick')
  await expect(leader).toHaveAccessibleName(/49/)
  await page.locator('#board .lb-list').focus()
  await page.keyboard.press('ArrowDown')
  await expect(leader).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#panel')).toBeHidden()
  await expect(strip).toHaveClass(/selected/)
  await expect(target).toContainText('49')
  await expect(play).toBeFocused()
  await play.press('Enter')
  await expect(page.locator('#raceCount')).toHaveText(/\/\s*49$/)
  await page.locator('#btnPause').click()
  await page.locator('#quit').click()
  await page.locator('#dropTarget').click()
  await expect(strip).not.toHaveClass(/selected/)
  await expect(page.locator('#dropTarget')).toBeHidden()
  await expect(target).toContainText('46')
  await expect(play).toBeFocused()
})

test.describe('SH-17 · phone challenge', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('a maximum score link asks for a match within the score cap', async ({ page }) => {
    await page.goto(game + '&lang=ru&s=188')
    await expect(page.locator('#record')).toContainText('42')
    await expect(page.locator('#message')).toContainText('188')
    await expect(page.locator('#targetText')).toContainText('188')
    await expect(page.locator('#targetStrip')).not.toContainText('189')
    const play = page.locator('#btnAgain')
    await expect(play).toBeInViewport({ ratio: 0.99 })
    await play.tap()
    await expect(page.locator('#raceCount')).toHaveText(/\/\s*188$/)
  })
})

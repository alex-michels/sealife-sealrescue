import { expect, test } from '@playwright/test'
import { installLeaderboardMock } from './helpers/mock-leaderboard'

const game = 'http://localhost:3000/games/seal-hunt-v1/index.html?lang=en&s=42'

test.use({
  serviceWorkers: 'block',
  viewport: { width: 390, height: 844 },
  reducedMotion: 'reduce',
})

test('SH-15 · a late score cannot interrupt replay, offline play or a language change', async ({
  page,
}) => {
  test.setTimeout(120000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/api/game-config?*', (route) => route.fulfill({ json: { standalone: true } }))
  await installLeaderboardMock(page, {
    resetAt: '2027-01-11T00:00:00.000Z',
    rank: 1,
    total: 1,
    makeRow: (_, row) => ({ ...row, score: 38 }),
  })
  let release!: () => void
  const delayed = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/leaderboard', async (route) => {
    await delayed
    await route.fallback()
  })
  // Simulate storage-restricted browsing and the manual share fallback.
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('Storage disabled')
      },
    })
    Object.defineProperty(navigator, 'share', { value: undefined })
    Object.defineProperty(navigator, 'clipboard', { value: undefined })
  })
  const now = Date.UTC(2027, 0, 5, 12)
  await page.clock.install({ time: now })
  await page.goto(game)
  await expect(page.locator('#message')).toContainText('42')
  await page.clock.pauseAt(now + 60000)
  await page.locator('#helpBtn').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('#helpBtn')).toBeFocused()
  await page.locator('#btnAgain').click()
  // Each tick advances a quarter second, the game's maximum simulation catch-up.
  const advance = async (seconds: number) => {
    for (let i = 0; i < seconds * 4; i++) await page.clock.fastForward(250)
  }
  await advance(21)
  await expect(page.locator('#liveGoal')).toContainText('Sprint over')
  const sent = page.waitForRequest(
    (r) => r.method() === 'POST' && r.url().endsWith('/api/leaderboard'),
  )
  const received = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/api/leaderboard'),
  )
  await advance(40)
  await sent
  await expect(page.locator('#btnAgain')).toHaveText('Play again')
  const score = await page.locator('#resultScore').innerText()
  const splits = await page.locator('#intervals li').allTextContents()
  expect(splits).toHaveLength(6)
  expect(splits.reduce((total, value) => total + Number(value), 0)).toBe(Number(score))
  await page.locator('#btnShareEnd').click()
  await expect(page.locator('#manualShare input')).toHaveValue(game.replace('s=42', 's=' + score))
  await page.keyboard.press('Escape')
  await page.locator('[data-lang="ru"]').click()
  await expect(page.locator('#dailyTask')).toContainText('Спринт окончен')
  await page.route('**/api/leaderboard/start?*', (route) => route.abort())
  await page.locator('#btnAgain').click()
  release()
  await received
  await advance(1)
  await expect(page.locator('#overlay')).toBeHidden()
  await expect(page.locator('#game')).toBeFocused()
  await expect(page.locator('#best')).toHaveText('38')
  await expect(page.locator('#paceDelta')).toBeVisible()
  // On tall phones the area to the right of the target is the sailboat's lane.
  const pace = await page.locator('#paceDelta').boundingBox()
  const goal = await page.locator('.race-meter').boundingBox()
  expect(pace!.x + pace!.width).toBeLessThanOrEqual(goal!.x + goal!.width)
  await page.keyboard.press('p')
  await expect(page.locator('#resume')).toBeFocused()
  await page.keyboard.press('p')
  await advance(60)
  await expect(page.locator('#board .lb-off')).toBeVisible()
  await expect(page.locator('#btnAgain')).toBeEnabled()
  expect(errors).toEqual([])
})

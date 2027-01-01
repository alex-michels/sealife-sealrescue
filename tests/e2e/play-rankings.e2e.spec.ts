import { test, expect } from '@playwright/test'
import { shore, spots } from '@/content/shoreBadges'

test.use({ viewport: { width: 320, height: 800 }, reducedMotion: 'reduce' })
for (const locale of ['ru', 'en'] as const) {
  test(`M3-T11 · ${locale} · completing a collection leaves rankings opt-in`, async ({
    page,
    context,
  }) => {
    const writes: string[] = []
    page.on('request', (req) => {
      const path = new URL(req.url()).pathname
      if (req.method() !== 'GET' && /(?:leaderboard|ranking|game-scores|quiz-scores)/.test(path))
        writes.push(path)
    })
    await page.goto(`http://localhost:3000/${locale}`)
    const main = page.getByRole('main')
    const guide = main.locator('[data-score-guide]')
    const order = locale === 'en' ? [...spots].reverse() : spots
    for (const spot of order) {
      await expect(guide).toHaveCount(0)
      const trigger = main.getByRole('button', { name: shore[locale][spot].action })
      await trigger.focus()
      await trigger.press('Enter')
      await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    }
    await expect(guide).toHaveCount(1)
    await expect(guide).toBeVisible()
    await expect(main.locator('#shore-' + order.at(-1) + ' [data-score-guide]')).toBeVisible()
    const quiz = guide.locator(`a[href="/${locale}/quizzes"]`)
    const games = guide.locator(`a[href="/${locale}/games"]`)
    await expect(quiz).toHaveAccessibleName(locale === 'ru' ? 'Квизы' : 'Quizzes')
    await expect(games).toHaveAccessibleName(locale === 'ru' ? 'Игры' : 'Games')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0])
    expect(
      (await context.cookies()).filter((c) => /quiz-player|game-player|player-key/.test(c.name)),
    ).toEqual([])
    const destination = locale === 'ru' ? quiz : games
    await destination.focus()
    await destination.press('Enter')
    await expect(page).toHaveURL(
      `http://localhost:3000/${locale}/${locale === 'ru' ? 'quizzes' : 'games'}`,
    )
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(writes).toEqual([])
  })
}

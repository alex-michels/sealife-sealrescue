import { readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { expect, test } from '@playwright/test'
import { installLeaderboardMock } from './helpers/mock-leaderboard'

const GAME = 'http://localhost:3000/games/seal-hunt-v1/index.html?game=seal-the-hunter&lang=en'
const MAX_BYTES = 800 * 1024
const MIN_FPS = 30

test.use({
  viewport: { width: 960, height: 540 },
  deviceScaleFactor: 1,
  reducedMotion: 'no-preference',
  serviceWorkers: 'block',
})

test('QA-34 · Seal Hunt runtime files stay below the static budget', async () => {
  // Inspect the same release as the browser in CI. Include every format and nested asset,
  // even when a particular browser only downloads one of several image encodings.
  const release = process.env.PLAYWRIGHT_STANDALONE_DIR
  const root = join(release || process.cwd(), 'public', 'games', 'seal-hunt-v1')
  const files: { name: string; bytes: number }[] = []
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue
    const path = join(entry.parentPath, entry.name)
    const name = relative(root, path).split(sep).join('/')
    if (
      name.startsWith('tools/') ||
      ['README.md', 'assets/README.md', 'package.json'].includes(name)
    )
      continue
    // Ignored local artwork sources are only exempt in a developer checkout.
    if (!release && name.endsWith('-src.png')) continue
    files.push({ name, bytes: statSync(path).size })
  }
  files.sort((a, b) => b.bytes - a.bytes)
  const total = files.reduce((sum, file) => sum + file.bytes, 0)
  await test.info().attach('seal-hunt-assets.json', {
    contentType: 'application/json',
    body: JSON.stringify({ total, limit: MAX_BYTES, files }, null, 2),
  })
  console.log(`Seal Hunt · ${files.length} files, ${total} / ${MAX_BYTES} bytes`)
  expect(files.map((file) => file.name)).toEqual(expect.arrayContaining(['index.html', 'game.js']))
  expect(total, `Largest files: ${JSON.stringify(files.slice(0, 5))}`).toBeLessThan(MAX_BYTES)
})

test('QA-34 · Seal Hunt sustains the frame budget during play', async ({ page }, info) => {
  test.setTimeout(60_000)
  await installLeaderboardMock(page)
  await page.route('**/api/game-config*', (route) => route.fulfill({ json: { standalone: true } }))
  await page.goto(GAME)
  await page.locator('#btnAgain').click()
  await expect(page.locator('#overlay')).toBeHidden()
  await expect(page.locator('#game')).toBeVisible()

  // Warm up the live simulation, backdrop and initial prey spawns before sampling.
  const clock = page.locator('#time')
  const remaining = async () => Number(await clock.innerText())
  const start = await remaining()
  await expect.poll(remaining, { timeout: 30_000 }).toBeLessThanOrEqual(start - 2)
  const before = await remaining()
  const samples = []
  for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowRight']) {
    await page.keyboard.down(key)
    const sample = await page.evaluate(async () => {
      // Real rAF timestamps include missed frames. The simulation steps at 60 Hz independently.
      const first = await new Promise<number>((resolve) => requestAnimationFrame(resolve))
      let end = first
      let frames = 0
      while (end - first < 1500) {
        end = await new Promise<number>((resolve) => requestAnimationFrame(resolve))
        frames++
      }
      const game = window as Window & { __fps?: number; __frameMs?: number }
      return {
        frames,
        elapsedMs: end - first,
        rafFps: (1000 * frames) / (end - first),
        gameFps: game.__fps ?? 0,
        workMs: game.__frameMs,
      }
    })
    await page.keyboard.up(key)
    samples.push(sample)
  }
  // An isolated scheduling stall can affect one window. Require both the browser and the
  // game's own rolling frame counter to meet the floor in at least two of the three runs.
  const median = samples.map((s) => Math.min(s.rafFps, s.gameFps)).sort((a, b) => a - b)[1]
  const report = { samples, median, floor: MIN_FPS, gameSeconds: before - (await remaining()) }
  await info.attach('seal-hunt-frames.json', {
    contentType: 'application/json',
    body: JSON.stringify(report, null, 2),
  })
  console.log('Seal Hunt · frame budget', JSON.stringify(report))
  await expect(page.locator('#overlay')).toBeHidden()
  await expect(page.locator('#btnPause')).toHaveAttribute('aria-pressed', 'false')
  expect(report.gameSeconds).toBeGreaterThanOrEqual(2)
  expect(median, JSON.stringify(report)).toBeGreaterThanOrEqual(MIN_FPS)
})

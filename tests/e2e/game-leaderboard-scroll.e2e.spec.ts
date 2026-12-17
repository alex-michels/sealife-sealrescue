import { test, expect, type Locator, type Page } from '@playwright/test'
import { installLeaderboardMock } from './helpers/mock-leaderboard'

const SLUG = 'seal-the-hunter'
const GAME = `http://localhost:3000/games/seal-hunt-v1/index.html?game=${SLUG}&lang=en`

// QA-32 / QA-07. Run the real game and canvas in Chromium, isolated from the CMS and SW.
test.use({ serviceWorkers: 'block', reducedMotion: 'reduce', deviceScaleFactor: 1 })

async function openGame(page: Page) {
  await installLeaderboardMock(page, { rank: 40, total: 120 })
  await page.route('**/api/game-config?*', (route) => route.fulfill({ json: { standalone: true } }))
  const now = Date.now()
  await page.clock.install({ time: now })
  await page.goto(GAME)
  await expect(page.locator('#langSwitch')).toBeVisible()
  await expect(page.locator('#btnAgain')).toHaveText('Play')
  await page.clock.pauseAt(now + 600_000)
}

// Observe the drawn seal, without exposing game state or changing its physics. The centred
// fur gradient in entities/seal.js spans the seal's diameter (the prey gradients are smaller).
async function observeSeal(page: Page) {
  return page.evaluateHandle(() => {
    const ctx = document.querySelector<HTMLCanvasElement>('#game')!.getContext('2d')!
    const gradient = ctx.createLinearGradient.bind(ctx)
    const point = { x: NaN, y: NaN }
    ctx.createLinearGradient = (x0, y0, x1, y1) => {
      if (x0 === 0 && x1 === 0 && y0 < -30 && y1 === -y0) {
        const transform = ctx.getTransform()
        point.x = transform.e
        point.y = transform.f
      }
      return gradient(x0, y0, x1, y1)
    }
    return {
      point,
      stop: () => {
        ctx.createLinearGradient = gradient
      },
    }
  })
}

test('QA-07 · keyboard round → three seconds counting the catch → scroll to the player', async ({
  page,
}) => {
  // 3,750 animation frames, including drawing. A single fastForward would skip the simulation.
  test.setTimeout(240_000)
  await page.setViewportSize({ width: 640, height: 360 })
  await openGame(page)
  const seal = await observeSeal(page)
  const starts: string[] = []
  const submissions: unknown[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.pathname === '/api/leaderboard/start') starts.push(url.searchParams.get('game') ?? '')
    if (url.pathname === '/api/leaderboard' && request.method() === 'POST')
      submissions.push(request.postDataJSON())
  })
  const token = page.waitForResponse('**/api/leaderboard/start?*')
  await page.locator('#btnAgain').click()
  expect((await token).ok()).toBe(true)
  await expect(page.locator('#overlay')).toBeHidden()
  await page.clock.runFor(32)
  const start = await seal.evaluate(({ point }) => point.x)
  await page.keyboard.down('ArrowRight')
  await page.clock.runFor(512)
  await page.keyboard.up('ArrowRight')
  expect(await seal.evaluate(({ point }) => point.x)).toBeGreaterThan(start + 50)
  await seal.evaluate(({ stop }) => stop())

  // Record the actual reveal of the interstitial, even if the final rAF is slightly off-tick.
  const transition = await page.evaluateHandle(() => {
    const overlay = document.getElementById('overlay')!
    const stamp = { at: -1 }
    const observer = new MutationObserver(() => {
      if (overlay.classList.contains('is-waiting')) {
        stamp.at = performance.now()
        observer.disconnect()
      }
    })
    observer.observe(overlay, { attributes: true, attributeFilter: ['class'] })
    return stamp
  })
  await page.clock.runFor(60_032 - 32 - 512)
  await expect(page.locator('#time')).toHaveText('0')
  await expect(page.locator('#message')).toContainText('Counting your catch')
  const board = page.locator('#board')
  const list = board.locator('.lb-list')
  const me = board.locator('.lb-row.me')
  await expect(me).toHaveCount(1)
  await expect(me.locator('.lb-rk')).toHaveText('#40')
  expect(starts).toEqual([SLUG])
  expect(submissions).toEqual([
    expect.objectContaining({
      game: SLUG,
      score: Number(await page.locator('#score').textContent()),
      token: 'test-play-token',
      durationMs: 60_000,
    }),
  ])

  // Regression from #30/#31. The ready list has no layout during the interstitial. A scroll
  // attempted only while hidden is lost. Give scrollToMe the full wait, then a visible frame.
  const elapsed = await transition.evaluate(({ at }) => performance.now() - at)
  expect(elapsed).toBeLessThan(64)
  await page.clock.runFor(2999 - elapsed)
  await expect(board).toBeHidden()
  await expect(page.locator('#btnAgain')).toBeHidden()
  expect(await list.evaluate((el) => [el.clientHeight, el.scrollTop])).toEqual([0, 0])
  await page.clock.runFor(33)
  await expect(board).toBeVisible()
  await expect(page.locator('#btnAgain')).toBeVisible()
  expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  expect(
    await me.evaluate((row) => {
      const player = row.getBoundingClientRect()
      const viewport = row.closest('.lb-list')!.getBoundingClientRect()
      return player.top >= viewport.top - 2 && player.bottom <= viewport.bottom + 2
    }),
  ).toBe(true)
})

test.describe('Seal The Hunter · touch', () => {
  test.use({ hasTouch: true, viewport: { width: 540, height: 960 } })

  test('QA-32 · touch steers and returning to a hidden round requires an explicit resume', async ({
    page,
  }) => {
    await openGame(page)
    const seal = await observeSeal(page)
    await page.locator('#btnAgain').tap()
    await expect(page.locator('#overlay')).toBeHidden()
    await page.clock.runFor(32)
    const start = await seal.evaluate(({ point }) => point.y)
    const session = await page.context().newCDPSession(page)
    // Keep a finger down through multiple simulation frames (a tap would release it immediately).
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: 162, y: 800, id: 1 }],
    })
    await page.clock.runFor(384)
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    expect(await seal.evaluate(({ point }) => point.y)).toBeGreaterThan(start + 50)
    await seal.evaluate(({ stop }) => stop())
    await page.clock.runFor(800)
    const timer = page.locator('#time')
    await expect(timer).toHaveText('59')

    await session.detach()
    // The headless shell keeps pages visible even during CDP freeze. Deliver both
    // transitions at the browser event boundary and exercise the real game handler.
    await page.evaluate(() => {
      for (const hidden of [true, false]) {
        Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
        document.dispatchEvent(new Event('visibilitychange'))
      }
      Reflect.deleteProperty(document, 'hidden')
    })
    const pause = page.locator('#btnPause')
    await expect(pause).toHaveAttribute('aria-pressed', 'true')
    await expect(pause).toHaveText('Resume')
    await page.clock.runFor(3000)
    await expect(timer).toHaveText('59')
    await pause.tap()
    await expect(pause).toHaveAttribute('aria-pressed', 'false')
    await expect(pause).toHaveText('Pause')
    await page.clock.runFor(1000)
    await expect(timer).toHaveText('58')
  })
})

// SH-12. Verify the actual canvas mapping, including equal scaling and centred letterboxing.
async function expectField(canvas: Locator, width: number, height: number) {
  const [w, h] = width >= height ? [960, 540] : [540, 960]
  const scale = Math.min(width / w, height / h)
  const expected = [
    width,
    height,
    scale,
    0,
    0,
    scale,
    (width - w * scale) / 2,
    (height - h * scale) / 2,
  ]
  await expect
    .poll(() =>
      canvas.evaluate((el: HTMLCanvasElement) => {
        const { a, b, c, d, e, f } = el.getContext('2d')!.getTransform()
        return [el.width, el.height, a, b, c, d, e, f].map((n) => Math.round(n * 1000))
      }),
    )
    .toEqual(expected.map((n) => Math.round(n * 1000)))
}

test('QA-32 · embedded field stays centred on fullscreen entry, exit and resize', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 800 })
  await installLeaderboardMock(page)
  await page.route('**/qa-game-frame', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<style>#frame{width:40vw;height:90vh}#frame:fullscreen{width:100vw;height:100vh}iframe{display:block;border:0;width:100%;height:100%}</style><div id="frame"><iframe allowfullscreen src="${GAME}"></iframe></div>`,
    }),
  )
  await page.goto('http://localhost:3000/qa-game-frame')
  const frame = page.frameLocator('#frame iframe')
  const canvas = frame.locator('#game')
  await expect(frame.locator('#langSwitch')).toBeHidden()
  await frame.locator('#btnAgain').click()
  await expect(frame.locator('#overlay')).toBeHidden()
  await expectField(canvas, 440, 720)

  await page.locator('#frame').evaluate((el) => el.requestFullscreen())
  expect(await page.evaluate(() => document.fullscreenElement?.id)).toBe('frame')
  const size = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))
  await expectField(canvas, size.width, size.height)
  await page.evaluate(() => document.exitFullscreen())
  await expectField(canvas, 440, 720)

  await page.setViewportSize({ width: 1600, height: 360 })
  await expectField(canvas, 640, 324)
})

import { expect, test } from '@playwright/test'

const GAME = 'http://localhost:3000/games/seal-hunt-v1/index.html?game=seal-the-hunter&lang=en'
type World = { w: number; h: number }
type Prey = { sp: { name: string; variant: string }; phase: number }
type PreyModule = {
  PREY: Prey[]
  spawnPrey(world: World): void
  scheduleStar(world: World): void
  starTick(elapsed: number): void
  drawPrey(ctx: CanvasRenderingContext2D, world: World): void
}

test.use({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  reducedMotion: 'reduce',
  serviceWorkers: 'block',
})

test('SH-18 · prey stay distinct by shape at phone scale and still under reduced motion', async ({
  page,
}) => {
  // Playwright serializes the function without the __name helper inserted by esbuild in CI.
  await page.addInitScript({ content: 'globalThis.__name = globalThis.__name || ((f) => f);' })
  await page.goto(GAME)
  await page.waitForFunction(() => 'SealI18n' in window)

  const samples = await page.evaluate(async () => {
    const path = '/games/seal-hunt-v1/entities/prey.js'
    const prey = (await import(/* @vite-ignore */ path)) as unknown as PreyModule
    const world = { w: 540, h: 960 }
    // Sample the centre of each uniform species roll, then force the separate rare pickup.
    const random = Math.random
    prey.PREY.length = 0
    try {
      for (let i = 0; i < 11; i++) {
        Math.random = () => (i + 0.5) / 11
        prey.spawnPrey(world)
      }
      Math.random = () => 0
      prey.scheduleStar(world)
      prey.starTick(60_000)
    } finally {
      Math.random = random
    }

    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 96
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('2D canvas unavailable')
    const scale = (innerWidth * devicePixelRatio) / world.w
    ctx.scale(scale, scale)
    const c = canvas.width / (2 * scale)
    // Identical radius, direction and position. Only the artwork should separate species.
    const pose = { x: c, y: c, px: c, py: c, r: 14, ang: 0, face: 1, dir: 1, vx: 80, vy: 0 }
    return prey.PREY.splice(0).map((sample) => {
      const render = (phase: number) => {
        ctx.clearRect(0, 0, 2 * c, 2 * c)
        prey.PREY.push(Object.freeze({ ...sample, ...pose, phase }))
        prey.drawPrey(ctx, world)
        prey.PREY.pop()
        return ctx.getImageData(0, 0, canvas.width, canvas.height).data
      }
      const a = render(0)
      const b = render(0.41)
      const still = a.every((value, i) => value === b[i])
      const pixels: number[] = []
      for (let i = 3; i < a.length; i += 4) {
        if (a[i] >= 128) pixels.push((i - 3) / 4)
      }
      // Area relative to length is less sensitive to an individual fin than bounding height.
      const xs = pixels.map((p) => p % canvas.width)
      const length = Math.max(...xs) - Math.min(...xs) + 1
      const { name, variant } = sample.sp
      return { name, variant, still, pixels, fullness: pixels.length / length ** 2 }
    })
  })

  expect(new Set(samples.map((s) => s.name)).size).toBe(12)
  for (const [i, a] of samples.entries()) {
    expect(a.still, a.name).toBe(true)
    expect(a.pixels.length, a.name).toBeGreaterThan(100)
    const mask = new Set(a.pixels)
    for (const b of samples.slice(0, i)) {
      if (a.variant !== b.variant) continue
      const shared = b.pixels.filter((p) => mask.has(p)).length
      const union = mask.size + b.pixels.length - shared
      expect(shared / union, `${a.name} vs ${b.name}`).toBeLessThan(0.99)
    }
  }

  // The daily shoal objective is playable without relying on colour.
  const round = samples.filter((s) => s.variant === 'round')
  const narrow = samples.filter((s) => s.variant === 'slim' || s.variant === 'eel')
  expect(round).toHaveLength(3)
  expect(narrow).toHaveLength(6)
  expect(Math.min(...round.map((s) => s.fullness))).toBeGreaterThan(
    1.1 * Math.max(...narrow.map((s) => s.fullness)),
  )
})

test('SH-18 · the coral sail clears the controls above the waterline on a phone', async ({
  page,
}) => {
  await page.route('**/api/game-config*', (route) => route.fulfill({ json: { standalone: true } }))
  await page.goto(GAME)
  await page.locator('#btnAgain').click()
  await expect(page.locator('#hud')).toBeVisible()
  // Sample the painted sky, excluding the HUD's occupied rectangles. The
  // coral mainsail and pennant are the only warm saturated colours up there.
  const visibleSail = () =>
    page.locator('#game').evaluate((node) => {
      const canvas = node as HTMLCanvasElement
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('2D canvas unavailable')
      const scale = canvas.width / canvas.clientWidth
      const height = Math.floor((canvas.height - (canvas.width * 16) / 9) / 2)
      const sky = ctx.getImageData(0, 0, canvas.width, height).data
      const panels = Array.from(document.querySelectorAll('#hud > div'), (p) =>
        p.getBoundingClientRect(),
      )
      let coral = 0
      for (let i = 0; i < sky.length; i += 4) {
        if (sky[i] < 205 || sky[i + 1] > 170 || sky[i + 2] > 120) continue
        const x = ((i / 4) % canvas.width) / scale
        const y = Math.floor(i / 4 / canvas.width) / scale
        if (!panels.some((p) => x >= p.left && x < p.right && y >= p.top && y < p.bottom)) coral++
      }
      return coral / (scale * scale)
    })
  await expect.poll(visibleSail).toBeGreaterThan(200)
})

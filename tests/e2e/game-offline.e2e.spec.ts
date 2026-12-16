import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import { z } from 'zod'

const scope = '/games/seal-hunt-v1/'
const start = scope + 'index.html'
const deployed = 'http://localhost:3000'
const manifest = z.object({
  name: z.string().trim().min(1),
  short_name: z.string().trim().min(1),
  display: z.literal('fullscreen'),
  theme_color: z.string().regex(/^#[0-9a-f]{6}$/i),
  background_color: z.string().regex(/^#[0-9a-f]{6}$/i),
  start_url: z.string(),
  id: z.string(),
  scope: z.string(),
  icons: z
    .array(
      z.object({
        src: z.string(),
        sizes: z.literal('any'),
        type: z.literal('image/svg+xml'),
      }),
    )
    .min(1),
})

async function controlled(page: Page) {
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
  return page.evaluate(async () => (await navigator.serviceWorker.ready).scope)
}

test('QA-33 · the deployed manifest starts the actual game and its SVG icon loads', async ({
  page,
  request,
}) => {
  await page.goto(deployed + start)
  const href = await page
    .locator('link[rel="manifest"]')
    .evaluate((link: HTMLLinkElement) => link.href)
  expect(href).toBe(deployed + scope + 'manifest.webmanifest')
  const response = await request.get(href)
  expect(response.status()).toBe(200)
  expect(response.headers()['content-type']).toMatch(/^application\/(manifest\+)?json\b/i)
  const devtools = await page.context().newCDPSession(page)
  const parsed = await devtools.send('Page.getAppManifest')
  await devtools.detach()
  expect(parsed.url).toBe(href)
  expect(parsed.errors).toEqual([])
  const app = manifest.parse(await response.json())
  expect(new URL(app.id, href).href).toBe(deployed + scope)
  expect(new URL(app.scope, href).href).toBe(deployed + scope)
  expect(new URL(app.start_url, href).href).toBe(page.url())
  expect(await controlled(page)).toBe(deployed + scope)
  for (const icon of app.icons) {
    const src = new URL(icon.src, href).href
    expect(src).toBe(deployed + scope + 'favicon.svg')
    const decoded = await page.evaluate(async (url) => {
      const image = new Image()
      image.src = url
      await image.decode()
      return image.naturalWidth > 0 && image.naturalHeight > 0
    }, src)
    expect(decoded).toBe(true)
  }
})

// Serve byte-different workers from one origin. Playwright routing cannot intercept
// a browser's update of the main service worker script.
const mime: Record<string, string> = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
}

async function releases() {
  const root = new URL('../../public' + scope, import.meta.url)
  const script = await readFile(new URL('sw.js', root), 'utf8')
  const original = script.match(/seal-hunt-static-v(\d+)/)
  if (!original) throw new Error('Missing versioned Seal Hunt cache')
  const [first, version] = original
  const next = 'seal-hunt-static-v' + (Number(version) + 1)
  const release = { cache: first, css: 'one', offline: false, broken: false }
  const server = createServer(async (req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname
    if (release.offline) {
      res.destroy()
      return
    }
    if (
      path === '/api/game-config' ||
      path === '/api/leaderboard/start' ||
      path === '/en/privacy'
    ) {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end('{"standalone":true}')
      return
    }
    const file = path.slice(scope.length)
    const type = mime[extname(file)]
    if (
      !path.startsWith(scope) ||
      !type ||
      !/^(?:(?:assets|core|render|entities)\/)?[\w-]+\.\w+$/.test(file)
    ) {
      res.writeHead(404).end()
      return
    }
    if (release.broken && file === 'style.css') {
      res.writeHead(503).end('unavailable')
      return
    }
    try {
      const body =
        file === 'sw.js'
          ? script.replace(first, release.cache)
          : await readFile(new URL(file, root))
      res.writeHead(200, {
        'Content-Type': type,
        'Cache-Control': 'public, max-age=0, must-revalidate',
      })
      res.write(body)
      if (file === 'style.css') res.write('\n/* release ' + release.css + ' */')
      res.end()
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve())
  })
  const addr = server.address()
  if (!addr || typeof addr === 'string') throw new Error('No HTTP port')
  return {
    origin: 'http://127.0.0.1:' + addr.port,
    first,
    next,
    release,
    close: () => {
      server.close()
      server.closeAllConnections()
    },
  }
}

test('QA-33 · two releases refresh online, survive offline and preserve other caches', async ({
  page,
}) => {
  const { origin, first, next, release, close } = await releases()
  const css = () => page.evaluate(async () => (await fetch('./style.css')).text())
  const cached = (name: string) =>
    page.evaluate(async (key) => {
      const cache = await caches.open(key)
      return (await cache.match('./style.css'))?.text()
    }, name)
  try {
    await page.goto(origin + start + '?game=seal-the-hunter&lang=en')
    expect(await controlled(page)).toBe(origin + scope)
    expect(await cached(first)).toContain('release one')
    await page.evaluate(async () => {
      const other = await caches.open('seal-run-phaser-other')
      await other.put('./style.css', new Response('unrelated copy'))
      await other.put('/api/leaderboard/start', new Response('unrelated response'))
    })
    // The old worker must see a changed static asset even before it learns of the release.
    release.css = 'two'
    expect(await css()).toContain('release two')
    await expect.poll(() => cached(first)).toContain('release two')
    release.broken = true
    expect(await page.evaluate(async () => (await fetch('./style.css')).status)).toBe(503)
    expect(await cached(first)).toContain('release two')
    release.broken = false
    release.cache = next
    await page.evaluate(async () => {
      await (await navigator.serviceWorker.ready).update()
    })
    await expect
      .poll(() => page.evaluate(() => caches.keys()))
      .toEqual(['seal-run-phaser-other', next])
    expect(await controlled(page)).toBe(origin + scope)
    expect(await cached(next)).toContain('release two')
    await page.evaluate(async () => {
      for (const path of [
        '/en/privacy',
        '/api/leaderboard/start?game=seal-the-hunter',
        './index.html?lang=ru',
        './assets/cover_mobile.webp',
      ]) {
        if (!(await fetch(path)).ok) throw new Error('fixture request failed')
      }
    })
    const urls = () =>
      page.evaluate(async (key) => (await (await caches.open(key)).keys()).map((r) => r.url), next)
    await expect.poll(urls).toContain(origin + scope + 'assets/cover_mobile.webp')
    for (const url of await urls()) {
      expect(url.startsWith(origin + scope)).toBe(true)
      expect(new URL(url).search).toBe('')
    }
    release.offline = true
    expect(await css()).toContain('release two')
    expect(
      await page.evaluate(() =>
        fetch('/api/leaderboard/start').then(
          () => true,
          () => false,
        ),
      ),
    ).toBe(false)
    const offline = await page.goto(origin + start + '?game=seal-the-hunter&lang=ru')
    expect(offline?.fromServiceWorker()).toBe(true)
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru')
    await expect(page.locator('#overlay')).toBeVisible()
    await page.locator('#btnAgain').click()
    await expect(page.locator('#overlay')).toBeHidden()
  } finally {
    close()
  }
})

test('QA-33 · a missing shell file leaves the installed game usable', async ({ page }) => {
  const { origin, first, next, release, close } = await releases()
  try {
    await page.goto(origin + start)
    await controlled(page)
    release.cache = next
    release.broken = true
    const state = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready
      const previous = navigator.serviceWorker.controller
      const done = new Promise<string>((resolve) => {
        reg.addEventListener(
          'updatefound',
          () => {
            const worker = reg.installing!
            const observe = () => {
              if (worker.state === 'redundant' || worker.state === 'activated')
                resolve(worker.state)
            }
            worker.addEventListener('statechange', observe)
            observe()
          },
          { once: true },
        )
      })
      await reg.update()
      return { state: await done, retained: navigator.serviceWorker.controller === previous }
    })
    expect(state).toEqual({ state: 'redundant', retained: true })
    expect(await page.evaluate(() => caches.keys())).toContain(first)
    release.offline = true
    expect(await page.evaluate(async () => (await fetch('./style.css')).text())).toContain(
      'release one',
    )
  } finally {
    close()
  }
})

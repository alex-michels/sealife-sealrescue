// Network-first for this game's static files only. Bump CACHE on every release.
const CACHE = 'seal-hunt-static-v27'
const ROOT = new URL('./', self.location.href)
const SHELL = [
  'index.html',
  'style.css',
  'game.js',
  'core/hunt.js',
  'render/feedback.js',
  'render/prey-art.js',
  'render/progress.js',
  'assets/title-en.svg',
  'assets/title-ru.svg',
  'assets/hunt.webp',
  'i18n.js',
  'core/balance.js',
  'core/sim.js',
  'core/input.js',
  'core/theme.js',
  'core/leaderboard.js',
  'core/alias.js',
  'entities/seal.js',
  'entities/prey.js',
  'render/scenery.js',
  'favicon.svg',
  'manifest.webmanifest',
].map((file) => new URL(file, ROOT).href)

// Load the image formats the browser actually requests, never the source art or dev tools.
const STATIC = new Set(SHELL)
for (const name of ['backdrop-landscape', 'backdrop-portrait']) {
  for (const ext of ['avif', 'webp', 'jpg']) {
    STATIC.add(new URL('assets/' + name + '.' + ext, ROOT).href)
  }
}

self.addEventListener('install', (event) => {
  // A missing file must fail the install and leave the previous worker in control.
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload', redirect: 'error' }))),
      )
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => /^seal-hunt-static-v\d+$/.test(key) && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (
    request.method !== 'GET' ||
    request.headers.has('range') ||
    request.headers.has('authorization')
  )
    return
  const url = new URL(request.url)
  const key = url.origin + url.pathname
  if (!STATIC.has(key)) return

  // Never store URL parameters. The static document reads language and game ID client-side.
  const network = fetch(request, { cache: 'no-cache' })
  event.waitUntil(
    network
      .then((response) => {
        if (
          url.search ||
          response.status !== 200 ||
          response.redirected ||
          /no-store|private/i.test(response.headers.get('cache-control') || '')
        )
          return
        const copy = response.clone()
        return caches.open(CACHE).then((cache) => cache.put(key, copy))
      })
      .catch(() => {}),
  ) // Storage failure must not break an online game.
  event.respondWith(
    network.catch(async () => {
      const cache = await caches.open(CACHE)
      return (await cache.match(key)) || Response.error()
    }),
  )
})

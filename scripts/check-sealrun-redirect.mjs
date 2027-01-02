// SR-12. Deliberately fixed destinations. Only an explicit operator check contacts the public sites.
import { JSDOM, VirtualConsole } from 'jsdom'

const origin = 'https://sealrun.sealife.info'
const canonical = (locale) => 'https://sealife.info/' + locale + '/games/seal-run'
const scenarios = [
  ['/', 'en'],
  ['/de', 'en'],
  ['/en/launch', 'en'],
  ['/rubble', 'en'],
  ['/ru', 'ru'],
  ['/ru/legacy?campaign=ignored', 'ru'],
  ['/?lang=ru', 'en'],
]
const bundle = '/games/seal-run-v1/'
const entry = bundle + 'index.html'

function options(method) {
  return {
    method,
    redirect: 'manual',
    credentials: 'omit',
    signal: AbortSignal.timeout(10000),
    cache: 'no-store',
  }
}

async function body(request, url, kind) {
  const response = await request(url, options('GET'))
  try {
    const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    const types = kind === 'page' ? ['text/html'] : ['application/javascript', 'text/javascript']
    if (response.status !== 200 || response.redirected || !response.body || !types.includes(mime))
      throw Error('Unavailable Seal Run ' + kind)
    let size = 0
    const chunks = []
    for await (const chunk of response.body) {
      size += chunk.length
      if (size > 2 * 1024 * 1024) throw Error('Oversized Seal Run ' + kind)
      chunks.push(chunk)
    }
    return Buffer.concat(chunks).toString('utf8')
  } finally {
    if (response.body && !response.bodyUsed) await response.body.cancel().catch(() => {})
  }
}

// Parse without executing scripts or loading subresources. Never follow CMS-provided URLs.
function inspectHTML(html, locale) {
  const { window } = new JSDOM(html, { virtualConsole: new VirtualConsole() })
  try {
    const doc = window.document
    if (doc.querySelector('base[href]')) throw Error('Unexpected base URL')
    if (!locale) {
      if (
        !doc.querySelector('canvas#ocean-preview') ||
        !doc.querySelector('script[type="module"][src="boot.js"]')
      )
        throw Error('Invalid Seal Run entry page')
      return
    }
    const root = doc.documentElement
    const frames = doc.querySelectorAll('iframe')
    const links = doc.querySelectorAll('link[rel="canonical"]')
    if (
      root.lang !== locale ||
      root.dataset.site !== 'sealife' ||
      !doc.querySelector('h1') ||
      links.length !== 1 ||
      links[0].getAttribute('href') !== canonical(locale) ||
      frames.length !== 1 ||
      frames[0].hasAttribute('srcdoc') ||
      frames[0].getAttribute('src') !== entry + '?lang=' + locale + '&game=seal-run'
    )
      throw Error('Invalid Seal Run page for ' + locale)
  } finally {
    window.close()
  }
}

export async function inspectSealRun(request = fetch) {
  const result = []
  for (const [path, locale] of scenarios) {
    const response = await request(origin + path, options('HEAD'))
    if (
      response.status !== 301 ||
      response.redirected ||
      response.headers.has('set-cookie') ||
      response.headers.get('location') !== canonical(locale)
    )
      throw Error('Incorrect Seal Run redirect for ' + path)
    result.push([path, response.status, locale])
  }
  for (const locale of ['en', 'ru']) {
    inspectHTML(await body(request, canonical(locale), 'page'), locale)
  }
  const site = 'https://sealife.info'
  inspectHTML(await body(request, site + entry, 'page'))
  const boot = await body(request, site + bundle + 'boot.js', 'script')
  if (!/\bimport\(\s*['"]\.\/game\.js['"]\s*\)/.test(boot)) throw Error('Invalid boot script')
  const game = await body(request, site + bundle + 'game.js', 'script')
  if (!/\bfrom\s+['"]\.\/core\/sim\.js['"]/.test(game)) throw Error('Invalid game script')
  return result
}
if (import.meta.main) {
  if (process.argv.length !== 3 || process.argv[2] !== '--live') {
    console.error('Use --live only after authorising launch and checking DNS.')
    process.exitCode = 2
  } else {
    try {
      console.table(await inspectSealRun())
    } catch {
      console.error('Seal Run check failed. Verify DNS, TLS, redirects, game pages and scripts.')
      process.exitCode = 1
    }
  }
}

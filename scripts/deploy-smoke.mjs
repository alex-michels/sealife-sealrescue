// QA-38. Runs on the Actions runner with Node 24, no app dependencies or CMS credentials.
import { setTimeout as delay } from 'node:timers/promises'

const leaderboard = '/api/leaderboard?game=seal-the-hunter&limit=1'
const game = '/games/seal-hunt-v1/index.html'
const legal = ['legal-notice', 'privacy', 'cookies', 'terms']

class SmokeFailure extends Error {}

function target(value) {
  // A bare HTTPS origin only. Avoid credentials, nonstandard ports, encoded hostnames and redirects.
  const match =
    /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*(sealife|sealrescue)\.info\/?$/i.exec(
      value,
    )
  if (!match || value.length > 262)
    throw new SmokeFailure('Expected an HTTPS origin under sealife.info or sealrescue.info')
  return { origin: new URL(value).origin, site: match[1].toLowerCase() }
}

export function targets(primary, other) {
  const first = target(primary)
  const second = other
    ? target(other)
    : {
        origin: first.origin,
        site: first.site === 'sealife' ? 'sealrescue' : 'sealife',
        preview: true,
      }
  if (first.site === second.site) throw new SmokeFailure('Use one origin per site')
  return [first, second]
}

function checkBody(path, site, body) {
  if (path === leaderboard) {
    // Leaderboard GET returns an empty page even if the seed is missing. Check the game separately.
    let board
    try {
      board = JSON.parse(body)
    } catch {
      throw new SmokeFailure('Invalid JSON')
    }
    if (
      !Array.isArray(board?.top) ||
      board.page !== 1 ||
      !Number.isSafeInteger(board.total) ||
      board.total < 0 ||
      !/^\d{4}-W\d{2}$/.test(board.season) ||
      board.error
    ) {
      throw new SmokeFailure('Invalid leaderboard')
    }
  } else if (path === game) {
    if (!body.includes('<canvas id="game"') || !body.includes('src="game.js"')) {
      throw new SmokeFailure('Missing game canvas or entry script')
    }
  } else {
    const locale = path.split('/')[1]
    const root = body.match(/<html\b[^>]*>/i)?.[0]
    if (
      !root?.includes(` data-site="${site}"`) ||
      !root.includes(` lang="${locale}"`) ||
      !/<h1\b/i.test(body)
    ) {
      throw new SmokeFailure('Wrong site, locale or page shell')
    }
    // A catch-all home page could also return HTTP 200, the right lang and the right site.
    const canonical = body.match(/<link\b[^>]*\brel="canonical"[^>]*>/i)?.[0]
    if (!canonical?.includes(` href="https://${site}.info${path}"`)) {
      throw new SmokeFailure('Canonical URL does not match the requested page')
    }
    if (
      path.includes('/games/') &&
      !body
        .match(/<iframe\b[^>]*>/i)?.[0]
        .includes(`src="${game}?lang=${locale}&amp;game=seal-the-hunter"`)
    ) {
      throw new SmokeFailure('Missing localized game iframe. Check baseline seed')
    }
  }
}

async function check(request, { origin, site, preview }, path, status, bootstrap) {
  const url = new URL(path, origin)
  if (preview && path !== leaderboard && path !== game) url.searchParams.set('site', site)
  let response
  try {
    response = await request(url, {
      method: 'GET',
      redirect: 'manual',
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })
    const missingGame = bootstrap && response.status === 404
    if (response.status !== status && !missingGame) {
      throw new SmokeFailure(`Expected ${status}, received ${response.status}`)
    }
    for (const [key, expected] of [
      ['x-content-type-options', 'nosniff'],
      ['referrer-policy', 'strict-origin-when-cross-origin'],
      ['x-frame-options', 'sameorigin'],
    ]) {
      if (response.headers.get(key)?.toLowerCase() !== expected) {
        throw new SmokeFailure(`Missing or incorrect ${key}`)
      }
    }
    const type = path === leaderboard ? 'application/json' : 'text/html'
    if (response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== type) {
      throw new SmokeFailure(`Expected ${type}`)
    }
    if (response.status === 404) return missingGame
    const chunks = []
    let bytes = 0
    for await (const chunk of response.body) {
      bytes += chunk.length
      if (bytes > 2 * 1024 * 1024) throw new SmokeFailure('Response too large')
      chunks.push(chunk)
    }
    checkBody(path, site, Buffer.concat(chunks).toString('utf8'))
    return false
  } catch (error) {
    // Never log a remote body, response headers, Location or a raw transport exception.
    const reason = error instanceof SmokeFailure ? error.message : 'Network failure or timeout'
    throw new SmokeFailure(`${site} ${path} — ${reason}`)
  } finally {
    if (response?.body && !response.bodyUsed) await response.body.cancel().catch(() => {})
  }
}

export async function smoke(
  sites,
  bootstrap,
  { request = fetch, pause = delay, warn = console.warn } = {},
) {
  const media = sites.find(({ site }) => site === 'sealife')
  if (sites.some(({ preview }) => preview)) {
    warn(
      '::warning title=QA-38::One origin only. The other site uses ?site= preview. Its host routing, DNS and TLS were not tested.',
    )
  }
  // Give systemd a bounded warm-up window. Never submit scores or request a play token.
  for (let attempt = 1; ; attempt++) {
    try {
      await check(request, media, leaderboard, 200)
      break
    } catch (error) {
      if (attempt === 8) throw error
      await pause(3000)
    }
  }
  for (const site of sites) {
    for (const locale of ['en', 'ru', 'de']) {
      if (locale !== 'de') await check(request, site, `/${locale}`, 200)
      for (const slug of legal) await check(request, site, `/${locale}/${slug}`, 200)
    }
    await check(request, site, '/de', 404)
    await check(request, site, site.site === 'sealife' ? '/de/articles' : '/de/rescue-centers', 404)
  }
  await check(request, media, game, 200)
  for (const locale of ['en', 'ru']) {
    const path = `/${locale}/games/seal-the-hunter`
    if (await check(request, media, path, 200, bootstrap)) {
      warn(
        `::warning title=QA-38::Bootstrap only. ${path} returned 404. Run baseline and repeat without bootstrap.`,
      )
    }
  }
}

if (import.meta.main) {
  try {
    const sites = targets(process.env.HEALTH_URL, process.env.OTHER_HEALTH_URL)
    if (process.argv[2] !== '--validate') {
      await smoke(sites, process.env.HEALTH_BOOTSTRAP === 'true')
      console.log('QA-38 checks finished. Review any warnings above.')
    }
  } catch (error) {
    const reason = error instanceof SmokeFailure ? error.message : 'Smoke checks interrupted'
    console.error(`::error title=QA-38::${reason}`)
    process.exitCode = 1
  }
}

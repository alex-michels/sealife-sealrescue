import assert from 'node:assert/strict'
import { test } from 'node:test'
import { smoke, targets } from '../../scripts/deploy-smoke.mjs'

const media = 'https://qa.sealife.info'
const rescue = 'https://qa.sealrescue.info'
const sites = targets(media, rescue)
const game = '/games/seal-hunt-v1/index.html'
const headers = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'SAMEORIGIN',
  'content-type': 'text/html; charset=utf-8',
}

function fixture(url) {
  const { pathname, searchParams, origin } = url
  if (pathname === '/api/leaderboard') {
    return Response.json(
      { top: [], total: 0, page: 1, season: '2026-W17' },
      {
        headers: { ...headers, 'content-type': 'application/json' },
      },
    )
  }
  if (pathname === game) {
    return new Response('<canvas id="game"></canvas><script src="game.js"></script>', { headers })
  }
  if (['/de', '/de/articles', '/de/rescue-centers'].includes(pathname)) {
    return new Response('Not found', { status: 404, headers })
  }
  const site = searchParams.get('site') ?? (origin === media ? 'sealife' : 'sealrescue')
  const lang = pathname.split('/')[1]
  const frame = pathname.includes('/games/')
    ? `<iframe src="${game}?lang=${lang}&amp;game=seal-the-hunter"></iframe>`
    : ''
  return new Response(
    `<html data-site="${site}" lang="${lang}"><link rel="canonical" href="https://${site}.info${pathname}"><h1>Title</h1>${frame}</html>`,
    { headers },
  )
}

// Every request is intercepted. In particular no post, cookie, follow-up redirect or live DNS.
function harness(override = () => undefined) {
  const requests = []
  const warnings = []
  const request = async (url, options) => {
    assert.equal(options.method, 'GET')
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'manual')
    assert.ok(options.signal instanceof AbortSignal)
    requests.push(url)
    return override(url, requests.length) ?? fixture(url)
  }
  return {
    requests,
    warnings,
    run: (origins = sites, bootstrap = false) =>
      smoke(origins, bootstrap, {
        request,
        pause: async () => {},
        warn: (line) => warnings.push(line),
      }),
  }
}

test('allow only project HTTPS origins and opposite target sites', () => {
  assert.throws(() => targets(), /Expected an HTTPS origin/)
  for (const value of [
    '',
    'http://sealife.info',
    'https://sealife.info:4040',
    'https://sealife.info/path',
    'https://sealife.info?site=sealife',
    'https://sealife.info#debug',
    'https://sealife.info.bad',
    'https://sealife.info@sealrescue.info',
    'https://notsealife.info',
    'https://127.0.0.1',
    'https://sealife.info\\@other.info',
    'https://sealife.info\n::error::redact',
  ]) {
    assert.throws(() => targets(value), /Expected an HTTPS origin/)
    assert.throws(() => targets(media, value || 'bad'), /Expected an HTTPS origin/)
  }
  assert.throws(() => targets(media, 'https://sealife.info'), /one origin per site/)
  assert.equal(targets('https://sealrescue.info/')[0].origin, 'https://sealrescue.info')
})

test('warm up once, then check both real hosts, legal routes, DE 404s and both game layers', async () => {
  const h = harness((_, count) =>
    count === 1 ? new Response('restart', { status: 503 }) : undefined,
  )
  await h.run(targets(rescue, media))
  assert.equal(h.requests.length, 37)
  assert.deepEqual(h.warnings, [])
  const visits = new Set(h.requests.map((url) => url.href))
  assert.equal(visits.size, 36)
  for (const origin of [media, rescue]) {
    for (const lang of ['ru', 'en', 'de']) {
      assert.ok(visits.has(origin + '/' + lang))
      for (const slug of ['legal-notice', 'privacy', 'terms', 'cookies'])
        assert.ok(visits.has(`${origin}/${lang}/${slug}`))
    }
  }
  for (const path of [
    '/en/games/seal-the-hunter',
    '/ru/games/seal-the-hunter',
    game,
    '/de/articles',
    '/api/leaderboard?game=seal-the-hunter&limit=1',
  ]) {
    assert.ok(visits.has(media + path))
  }
  assert.ok(visits.has(rescue + '/de/rescue-centers'))
})

test('one origin keeps the preview on the supplied host and warns about incomplete host coverage', async () => {
  const h = harness()
  await h.run(targets(rescue))
  assert.ok(h.requests.every((url) => url.origin === rescue))
  assert.ok(h.requests.some((url) => url.href === rescue + '/en?site=sealife'))
  assert.match(h.warnings[0], /DNS and TLS/)
})

test('bootstrap relaxes only missing localized game pages, never the static game or broken embeds', async () => {
  const missing = () => new Response('Not found', { status: 404, headers })
  const h = harness((url) =>
    url.pathname.includes('/games/seal-the-hunter') ? missing() : undefined,
  )
  await assert.rejects(h.run(), /Expected 200, received 404/)
  await h.run(sites, true)
  assert.equal(h.warnings.length, 2)
  await assert.rejects(
    harness((url) => (url.pathname === game ? missing() : undefined)).run(sites, true),
    /Expected 200/,
  )
  await assert.rejects(
    harness((url) =>
      url.pathname === '/ru/games/seal-the-hunter'
        ? new Response(
            '<html data-site="sealife" lang="ru"><link rel="canonical" href="https://sealife.info/ru/games/seal-the-hunter"><h1>Game</h1>',
            { headers },
          )
        : undefined,
    ).run(sites, true),
    /game iframe/,
  )
})

test('redirects, false positives and security regressions fail without exposing response data', async () => {
  const bad = async (path, response, pattern) => {
    const h = harness((url) => (url.pathname === path ? response() : undefined))
    await assert.rejects(h.run(), (error) => {
      assert.doesNotMatch(error.message, /sensitive/)
      assert.match(error.message, pattern)
      return true
    })
  }
  await bad('/ru', () => Response.redirect('https://other.invalid/sensitive'), /received 302/)
  await bad('/en', () => fixture(new URL(rescue + '/ru')), /Wrong site/)
  await bad('/de/terms', () => fixture(new URL(media + '/ru/terms')), /locale/)
  await bad('/de/cookies', () => fixture(new URL(media + '/de/privacy')), /Canonical URL/)
  await bad('/de/articles', () => new Response('sensitive'), /Expected 404/)
  await bad(
    '/api/leaderboard',
    () =>
      Response.json(
        { error: 'sensitive' },
        {
          headers: { ...headers, 'content-type': 'application/json' },
        },
      ),
    /Invalid leaderboard/,
  )
  await bad(game, () => new Response('sensitive', { headers }), /game canvas/)
  for (const name of ['x-content-type-options', 'referrer-policy', 'x-frame-options']) {
    await bad(
      '/de/legal-notice',
      () => new Response('sensitive', { headers: { ...headers, [name]: 'wrong' } }),
      new RegExp(name),
    )
  }
})

test('the readiness check has a finite retry budget and redacts transport errors', async () => {
  const h = harness(() => {
    throw new Error('sensitive network error')
  })
  await assert.rejects(h.run(), /Network failure or timeout$/)
  assert.equal(h.requests.length, 8)
})

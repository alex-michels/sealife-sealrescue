import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { inspectSealRun } from '../../scripts/check-sealrun-redirect.mjs'

const game = (lang) => 'https://sealife.info/' + lang + '/games/seal-run'
const host = 'https://sealrun.sealife.info'
const base = 'https://sealife.info/games/seal-run-v1/'
const files = ['index.html', 'boot.js', 'game.js']
const assets = new Map(
  files.map((name) => [base + name, readFileSync('public/games/seal-run-v1/' + name)]),
)
const html = (text) =>
  new Response(text, { headers: { 'content-type': 'text/html; charset=utf-8' } })
function page(lang) {
  return `<html data-site="sealife" lang="${lang}"><head><link rel="canonical" href="${game(lang)}"></head>
 <body><h1>Seal Run</h1><iframe src="/games/seal-run-v1/index.html?lang=${lang}&amp;game=seal-run"></iframe></body></html>`
}
const fixture = (url, options) => {
  assert.equal(options.credentials, 'omit')
  assert.equal(options.cache, 'no-store')
  assert.ok(options.signal instanceof AbortSignal)
  assert.equal(options.redirect, 'manual')
  if (url.startsWith(host + '/')) {
    assert.equal(options.method, 'HEAD')
    const ru = /^\/ru(?:\/|$)/.test(new URL(url).pathname)
    return Response.redirect(game(ru ? 'ru' : 'en'), 301)
  }
  assert.equal(options.method, 'GET')
  if (assets.has(url)) {
    if (url.endsWith('.html')) return html(assets.get(url))
    return new Response(assets.get(url), { headers: { 'content-type': 'text/javascript' } })
  }
  assert.ok([game('ru'), game('en')].includes(url))
  return html(page(url === game('en') ? 'en' : 'ru'))
}
test('SR-12 · verifies a single permanent redirect and both final game pages', async () => {
  const called = []
  const results = await inspectSealRun((url, options) => {
    called.push(url)
    return fixture(url, options)
  })
  assert.deepEqual(called.slice(7), [game('en'), game('ru'), ...assets.keys()])
  assert.equal(results.length, 7)
})
test('SR-12 · rejects temporary redirects, leaked parameters, locale loss, and missing pages', async () => {
  for (const bad of [
    new Response(null, { status: 301, headers: { location: game('ru'), 'set-cookie': 'test=1' } }),
    Response.redirect(game('en'), 302),
    Response.redirect(game('ru') + '?campaign=ignored', 301),
    Response.redirect(game('en'), 301),
  ]) {
    await assert.rejects(
      inspectSealRun((url, options) => (url.includes('campaign') ? bad : fixture(url, options))),
      /redirect/,
    )
  }
  for (const bad of [
    new Response(null, { status: 404 }),
    new Response(null, { headers: { 'content-type': 'application/json' } }),
  ]) {
    await assert.rejects(
      inspectSealRun((url, options) => (url === game('ru') ? bad : fixture(url, options))),
      /page/,
    )
  }
})

test('SR-12 · reject a 200 fallback, wrong locale, wrong site, fake frame and changes to the target', async () => {
  for (const value of [
    '<h1>Generic page</h1>',
    page('en'),
    page('ru').replace('data-site="sealife"', 'data-site="sealrescue"'),
    page('ru').replace('lang=ru', 'lang=en'),
    page('ru').replace('game=seal-run', 'game=seal-the-hunter'),
    page('ru').replace('src=', 'data-src='),
    page('ru').replace('<head>', '<head><base href="https://other.invalid/">'),
    page('ru').replace('<iframe ', '<iframe srcdoc="placeholder" '),
    page('ru').replace(game('ru'), game('en')),
    page('ru').replace('<iframe ', '<!-- <iframe ').replace('</iframe>', '</iframe> -->'),
  ]) {
    await assert.rejects(
      inspectSealRun((url, opts) => (url === game('ru') ? html(value) : fixture(url, opts))),
      /page|base URL/,
    )
  }
})

test('SR-12 · reject an absent or oversized package, HTML instead of JS and the wrong entry module', async () => {
  for (const [name, response] of [
    ['index.html', html('<h1>Fallback</h1>')],
    ['index.html', html('x'.repeat(2 * 1024 * 1024 + 1))],
    ['boot.js', html('not javascript')],
    [
      'game.js',
      new Response('wrong bundle', { headers: { 'content-type': 'application/javascript' } }),
    ],
    ['game.js', Response.redirect('https://other.invalid/', 302)],
  ]) {
    await assert.rejects(
      inspectSealRun((url, opts) => (url === base + name ? response : fixture(url, opts))),
      /page|script/,
    )
  }
})

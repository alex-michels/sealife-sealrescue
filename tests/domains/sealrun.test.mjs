import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { inspectSealRun } from '../../scripts/check-sealrun-redirect.mjs'

const game = (lang) => 'https://sealife.info/' + lang + '/games/seal-run'
const host = 'https://sealrun.sealife.info'
const fixture = (url, options) => {
  assert.equal(options.method, 'HEAD')
  assert.equal(options.redirect, 'manual')
  if (url.startsWith(host + '/')) {
    const ru = /^\/ru(?:\/|$)/.test(new URL(url).pathname)
    return Response.redirect(game(ru ? 'ru' : 'en'), 301)
  }
  assert.ok([game('ru'), game('en')].includes(url))
  return new Response(null, { headers: { 'content-type': 'text/html; charset=utf-8' } })
}
test('SR-12 · verifies a single permanent redirect and both final game pages', async () => {
  const called = []
  const results = await inspectSealRun((url, options) => {
    called.push(url)
    return fixture(url, options)
  })
  assert.deepEqual(called.slice(-2), [game('en'), game('ru')])
  assert.equal(results.length, 7)
})
test('SR-12 · rejects temporary redirects, leaked parameters, locale loss, and missing pages', async () => {
  for (const bad of [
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

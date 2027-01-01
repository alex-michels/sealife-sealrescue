import { existsSync } from 'node:fs'
import { expect, it } from 'vitest'
import { gameFrames, reviewedFrame } from '@/games/reviewedFrame'

it('EU-05 · every reviewed option is a bundled local game with a versioned path', () => {
  for (const [slug, frame] of gameFrames) {
    expect(frame).toMatch(/^\/games\/[a-z0-9-]+-v\d+\/index\.html$/)
    expect(existsSync('public' + frame)).toBe(true)
    expect(reviewedFrame(slug, frame)).toBe(frame)
    expect(reviewedFrame(slug + '?name=X', frame)).toBeNull()
    for (const invalid of [
      null,
      undefined,
      {},
      new URL('https://elsewhere.invalid' + frame),
      '//elsewhere.invalid' + frame,
      'https://elsewhere.invalid' + frame,
      frame + '?tracking=on',
      frame + '#redirect',
      frame + '/../index.html',
      frame.replace('games/', 'games/%2e%2e/'),
      frame.replaceAll('/', '\\'),
    ])
      expect(reviewedFrame(slug, invalid)).toBeNull()
  }
  expect(reviewedFrame('seal-run', gameFrames.get('seal-the-hunter'))).toBeNull()
})

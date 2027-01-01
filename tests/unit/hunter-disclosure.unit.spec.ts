import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { legalDocs } from '@/site/legal'
import { routeLocales } from '@/i18n/config'

for (const locale of routeLocales) {
  it(
    'SH-10 · ' + locale + ' discloses only the current player cookie and two explicit preferences',
    () => {
      const sections = legalDocs.privacy[locale].sections.filter((s) =>
        s.paragraphs.some((p) => p.includes('seal_hunt_player')),
      )
      expect(sections).toHaveLength(1)
      const text = sections[0].paragraphs.join(' ')
      expect([...new Set(text.match(/seal_hunt_\w+/g))].sort()).toEqual([
        'seal_hunt_lang',
        'seal_hunt_player',
        'seal_hunt_sound',
      ])
      for (const word of [
        '/api/leaderboard',
        'HttpOnly',
        'SameSite=Lax',
        'IP',
        'localStorage',
        'UTC',
      ])
        expect(text).toContain(word)
    },
  )
}

it('SH-10 · game links stay on the site and do not request the retired alpha keys', () => {
  const game = 'public/games/seal-hunt-v1/'
  const html = readFileSync(game + 'index.html', 'utf8')
  const ids = [...html.matchAll(/data-legal="([^"]+)"/g)].map((m) => m[1]).sort()
  expect(ids).toEqual(['cookies', 'legal-notice', 'privacy', 'terms'])
  const scripts = ['game.js', 'i18n.js'].map((file) => readFileSync(game + file, 'utf8')).join('\n')
  expect(scripts).not.toMatch(/seal_hunt_(?:seed|best)\b/)
})

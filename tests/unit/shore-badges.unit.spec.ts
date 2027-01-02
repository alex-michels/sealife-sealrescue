import { describe, expect, it } from 'vitest'
import { emptyAlbum, shore, spots, toggleSpot } from '@/content/shoreBadges'
import { badgeUrl } from '@/site/shoreBadge'
import { sites } from '@/site/config'

describe('M1-T26 · one-visit badges', () => {
  it('keeps discovery order and never grants another badge for reopening a panel', () => {
    const first = toggleSpot(emptyAlbum, 'light')
    const second = toggleSpot(first, 'seal')
    const closed = toggleSpot(second, 'light')
    const reopened = toggleSpot(closed, 'light')
    const complete = toggleSpot(reopened, 'sail')
    expect(emptyAlbum).toEqual({ found: [], open: [] })
    expect(first.found).toEqual(['light'])
    expect(second.open).toEqual(['light', 'seal'])
    expect(closed.open).toEqual(['seal'])
    expect(closed.found).toEqual(['light', 'seal'])
    expect(reopened.found).toEqual(closed.found)
    expect(complete.found).toEqual(['light', 'seal', 'sail'])
    expect(badgeUrl('ru', 'light', complete.found)).toEqual(badgeUrl('ru', 'light', first.found))
    expect(badgeUrl('ru', 'sail', reopened.found)).toBeNull()
  })

  for (const locale of ['ru', 'en'] as const) {
    it(`provides three distinct, self-contained pictures in ${locale} only after discovery`, () => {
      const awards = new Set<string>()
      for (const [i, spot] of spots.entries()) {
        expect(badgeUrl(locale, spot, spots.slice(0, i))).toBeNull()
        const uri = badgeUrl(locale, spot, spots)
        expect(uri).toMatch(/^data:image\/svg\+xml;charset=utf-8,/)
        const svg = decodeURIComponent(uri?.split(',')[1] ?? '')
        expect(svg).toContain(`lang="${locale}"`)
        expect(svg).toContain(shore[locale][spot].title)
        expect(svg).toContain(sites.sealife.brand[locale])
        expect(svg).toContain(`0${i + 1} / 03`)
        expect(svg).not.toMatch(/<script|<foreignObject|<image|href=|onload=|url\([^#]/i)
        awards.add(svg.replace(/<text[^>]*>.*?<\/text>|<title>.*?<\/title>/g, ''))
      }
      expect(awards.size).toBe(3)
    })
  }
})

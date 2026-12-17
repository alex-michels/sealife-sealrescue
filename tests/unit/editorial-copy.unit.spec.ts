import { describe, expect, it } from 'vitest'
import { editorialCopy } from '@/agents/editorialCopy'

const event = {
  name: 'Harbour Rescue Centre',
  action: 'released two rehabilitated grey seal pups back into the wild',
  eventDate: '2026-09-09',
  sourceUrl: 'https://centre.example/events/release',
  official: true,
  slug: 'rescue-news-2026-09-09-42',
}

describe('M3-T01 · editorial copy from one checked event', () => {
  it('keeps the subject, qualifiers and destination, with a dated attribution', () => {
    const copy = editorialCopy(event)
    expect(copy.title).toBe(
      'Harbour Rescue Centre releases two rehabilitated grey seal pups back into the wild',
    )
    expect(copy.excerpt).toBe('9 September 2026 · From the centre’s own account')
    expect(copy.paragraphs).toEqual([
      'Harbour Rescue Centre says it released two rehabilitated grey seal pups back into the wild on 9 September 2026.',
    ])
    expect(copy.related).toEqual({
      label: 'More rescue news',
      url: 'https://sealife.info/en/news?topic=rescue',
    })
  })

  it('attributes a third-party account without implying confirmation or current status', () => {
    const copy = editorialCopy({
      ...event,
      action: 'closed its visitor centre',
      sourceUrl: 'https://www.coast.example/news/update',
      official: false,
    })
    expect(copy.paragraphs).toEqual([
      'According to coast.example, Harbour Rescue Centre closed its visitor centre on 9 September 2026.',
    ])
    for (const text of [copy.excerpt, copy.vk, copy.telegram]) {
      expect(text).toContain('coast.example')
      expect(text).not.toMatch(/confirmed|centre’s own account|still closed|says it/)
    }
  })

  it('prepares distinct manual posts with the same clean article URL', () => {
    const { vk, telegram } = editorialCopy(event)
    expect(vk).not.toBe(telegram)
    for (const text of [vk, telegram]) {
      expect(text).toContain(event.name)
      expect(text).toContain('two rehabilitated grey seal pups back into the wild')
      expect(text).toContain('9 September 2026')
      expect(text.match(/https?:\/\/\S+/g)).toEqual([`https://sealife.info/en/${event.slug}`])
    }
  })

  it.each([
    ['rescued a seal', 'rescues a seal'],
    ['admitted a seal', 'admits a seal'],
    ['treated an injured seal', 'treats an injured seal'],
    ['rehabilitated a seal', 'rehabilitates a seal'],
    ['transferred a sea lion', 'transfers a sea lion'],
    ['returned 3 seals to the wild', 'returns 3 seals to the wild'],
    ['took in an orphaned seal pup', 'takes in an orphaned seal pup'],
    ['opened a new hospital', 'opens a new hospital'],
    ['reopened its visitor centre', 'reopens its visitor centre'],
    ['closed a unit', 'closes a unit'],
  ])('only changes the headline verb for %s', (action, headline) => {
    const copy = editorialCopy({ ...event, action })
    expect(copy.title).toBe(`${event.name} ${headline}`)
    expect(copy.paragraphs[0]).toContain(action)
  })

  it('does not silently invent a headline for new kinds of event', () => {
    expect(() => editorialCopy({ ...event, action: 'planned a release' })).toThrow(
      'unsupported_news_action',
    )
  })
})

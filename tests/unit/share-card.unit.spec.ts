import { afterEach, describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import { publicCard, shareCardPath } from '@/site/shareCardPath'
import { cardText, renderShareCard } from '@/site/renderShareCard'
import { socialMetadata } from '@/site/social'
import { articleJsonLd } from '@/site/jsonLd'

afterEach(() => vi.unstubAllGlobals())

describe('M1-T11 · SeaLife share cards', () => {
  const doc = { id: 8, type: 'news', title: 'Как слышит тюлень?', _status: 'published' } as const
  it('uses the public title for both social networks and the Article image', () => {
    const card = publicCard('ru', 'content', doc)
    expect(card?.url).toMatch(/^https:\/\/sealife\.info\/share\/ru\/content\/8\/[a-f0-9]{16}\.png$/)
    const page = { site: 'sealife', locale: 'ru', title: 'SEO title', path: '/slug' } as const
    const metadata = socialMetadata({ ...page, card })
    expect(metadata.openGraph).toMatchObject({
      images: [{ url: card?.url, alt: 'Тюлень.Инфо · ' + doc.title, width: 1200, height: 630 }],
    })
    expect(metadata.twitter).toMatchObject({ images: [{ url: card?.url, alt: card?.alt }] })
    expect(
      articleJsonLd({ ...page, title: doc.title, image: card?.url, isNews: true }),
    ).toMatchObject({ image: card?.url, '@type': 'NewsArticle' })
  })
  it('versions the title, locale, kind, collection and record independently', () => {
    const input = {
      collection: 'content',
      id: 8,
      locale: 'en',
      kind: 'article',
      title: 'News',
    } as const
    const path = shareCardPath(input)
    expect(shareCardPath({ ...input })).toBe(path)
    for (const change of [
      { title: 'Revised' },
      { locale: 'ru' },
      { kind: 'meme' },
      { id: 9 },
      { collection: 'games' },
    ] as const) {
      expect(shareCardPath({ ...input, ...change })).not.toBe(path)
    }
  })
  it('falls back to the brand card for service pages and does not advertise an unpublished card', () => {
    for (const override of [{ type: 'page' }, { _status: 'draft' }, { title: ' ' }] as const)
      expect(publicCard('ru', 'content', { ...doc, ...override })).toBeUndefined()
    expect(
      socialMetadata({ site: 'sealrescue', locale: 'de', title: 'Datenschutz', path: '/privacy' })
        .openGraph,
    ).toMatchObject({ images: [{ url: 'https://sealrescue.info/brand/sealrescue/og-en.png' }] })
  })
  it('renders actual Cyrillic and Latin glyphs offline, even for an extremely long title', async () => {
    const original = globalThis.fetch
    const external = vi.fn()
    vi.stubGlobal('fetch', async (url: string | URL | Request) => {
      if (String(url).startsWith('data:')) return original(url)
      external()
      throw new Error('Unexpected request outside the renderer')
    })
    expect(cardText('🦭  Ёж   &   Åland — текст')).toBe('Ёж & Åland — текст')
    const sample = async (title: string) => {
      const png = await renderShareCard({ locale: 'ru', kind: 'article', title })
      const image = sharp(png)
      expect(await image.metadata()).toMatchObject({ format: 'png', width: 1200, height: 630 })
      return image
        .extract({ left: 66, top: 193, width: 530, height: 285 })
        .greyscale()
        .raw()
        .toBuffer()
    }
    const a = await sample('Волны и тюлени')
    const b = await sample('Тюлень на льду')
    expect(a.equals(b)).toBe(false)
    expect(a.filter((v) => v < 80).length).toBeGreaterThan(3000)
    await sample('ШЩЖЮФЫМ'.repeat(100))
    await sample('Квиз №3 · Łódź, Åland and seals 🦭')
    expect(external).not.toHaveBeenCalled()
  }, 30000)
})

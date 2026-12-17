// @vitest-environment jsdom
import type { Page } from 'playwright'
import { describe, expect, it } from 'vitest'
import { inspectPage } from '@/agents/seoInspect'
import { articleJsonLd, websiteJsonLd } from '@/site/jsonLd'

// Exercise the same detached DOMParser callback without opening a browser or sending requests.
const page = {
  evaluate: async (extract: (html: string) => unknown, html: string) => extract(html),
} as unknown as Page

const en = 'https://sealife.info/en'
const ru = 'https://sealife.info/ru'
const expected = { url: en, alternates: { en, ru, 'x-default': en } }

function markup({ url, alternates }: { url: string; alternates: Record<string, string> }) {
  return [
    '<title>  SeaLife  &amp;   seals  </title>',
    '<meta name="description" content="Seal stories">',
    `<link rel="canonical" href="${url}">`,
    ...Object.entries(alternates).map(
      ([lang, href]) => `<link rel="alternate" hreflang="${lang}" href="${href}">`,
    ),
  ].join('')
}
const good = markup(expected)
const ld = (value: unknown) =>
  `<script type="application/ld+json">${JSON.stringify(value)}</script>`

describe('M3-T03 — rendered HTML', () => {
  it('reads streamed metadata, ignores SVG titles and accepts empty decorative alt', async () => {
    const html = [
      '<body><svg><title>Decorative icon</title></svg><img alt=""><img alt="Seal">',
      '<script>document.title = "must not run"</script>',
      good,
      '<link rel="alternate" type="application/rss+xml" href="/rss">',
    ].join('')
    expect(await inspectPage(page, html, expected)).toEqual({
      title: 'SeaLife & seals',
      problems: [],
    })
    expect(document.querySelector('img')).toBeNull()
  })

  it('reports each missing or blank item once in stable order', async () => {
    const html = '<title> </title><meta name="description" content=" "><img><img>'
    expect(await inspectPage(page, html, { ...expected, schema: 'WebSite' })).toEqual({
      title: '',
      problems: ['title', 'description', 'alt', 'canonical', 'hreflang', 'schema'],
    })
  })

  it('detects duplicates even when the first value is correct', async () => {
    expect((await inspectPage(page, good + good, expected)).problems).toEqual([
      'title',
      'description',
      'canonical',
      'hreflang',
    ])
  })

  it('checks canonical attributes literally and requires the exact hreflang set', async () => {
    const wrongCanonical = '<base href="https://sealife.info">' + good.replace(en, '/en')
    expect((await inspectPage(page, wrongCanonical, expected)).problems).toEqual(['canonical'])
    for (const html of [
      good.replace('hreflang="ru"', 'hreflang="en"'),
      good.replace('hreflang="en"', 'hreflang="de"'),
      good.replace('hreflang="x-default"', ''),
      good.replace(ru, 'https://sealrescue.info/ru'),
      good + `<link rel="alternate" hreflang="de" href="${en}">`,
    ]) {
      expect((await inspectPage(page, html, expected)).problems).toEqual(['hreflang'])
    }
  })

  it('uses the available locales for untranslated content and the three legal locales', async () => {
    const only = { url: ru + '/item', alternates: { ru: ru + '/item', 'x-default': ru + '/item' } }
    const legal = {
      url: 'https://sealife.info/de/privacy',
      alternates: {
        de: 'https://sealife.info/de/privacy',
        en: en + '/privacy',
        ru: ru + '/privacy',
        'x-default': en + '/privacy',
      },
    }
    for (const contract of [only, legal]) {
      expect((await inspectPage(page, markup(contract), contract)).problems).toEqual([])
    }
  })
})

describe('M3-T03 — project JSON-LD', () => {
  it.each(['sealife', 'sealrescue'] as const)(
    'accepts the %s home page publisher',
    async (site) => {
      const url = `https://${site}.info/ru`
      const fallback = `https://${site}.info/en`
      const home = { url, alternates: { ru: url, en: fallback, 'x-default': fallback } }
      const html = markup(home) + ld(websiteJsonLd(site, 'ru'))
      expect((await inspectPage(page, html, { ...home, schema: 'WebSite' })).problems).toEqual([])
    },
  )

  it.each(['Article', 'NewsArticle'] as const)(
    'checks the %s contract and page identity',
    async (schema) => {
      const doc = {
        url: en + '/story',
        alternates: { en: en + '/story', 'x-default': en + '/story' },
        schema,
      }
      const data = articleJsonLd({
        site: 'sealife',
        locale: 'en',
        title: 'Story',
        path: '/story',
        publishedAt: '2026-07-26T10:00:00Z',
        isNews: schema === 'NewsArticle',
      })
      const inspect = (value: unknown) => inspectPage(page, markup(doc) + ld(value), doc)
      expect((await inspect(data)).problems).toEqual([])
      for (const changes of [
        { '@context': 'https://other.example' },
        { '@type': schema === 'Article' ? 'NewsArticle' : 'Article' },
        { inLanguage: 'ru' },
        { mainEntityOfPage: ru + '/story' },
        { headline: '  ' },
        { datePublished: 'not a date' },
        { publisher: null },
      ]) {
        expect((await inspect({ ...data, ...changes })).problems).toEqual(['schema'])
      }
    },
  )

  it('flags malformed extra JSON-LD even when no page schema is required or another is valid', async () => {
    const malformed = '<script type="application/ld+json">{bad}</script>'
    expect((await inspectPage(page, good + malformed, expected)).problems).toEqual(['schema'])
    const html = good + ld(websiteJsonLd('sealife', 'en')) + malformed
    expect((await inspectPage(page, html, { ...expected, schema: 'WebSite' })).problems).toEqual([
      'schema',
    ])
  })
})

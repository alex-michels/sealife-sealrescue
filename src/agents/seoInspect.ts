import type { Page } from 'playwright'
import { z } from 'zod'

type ExpectedPage = {
  url: string
  alternates: Record<string, string>
  schema?: 'WebSite' | 'Article' | 'NewsArticle'
}

type Inspection = {
  title: string
  problems: Array<'title' | 'description' | 'alt' | 'canonical' | 'hreflang' | 'schema'>
}

// Playwright serializes this function. Keep it self-contained and use an inert document
// in the network-isolated page. Never navigate, insert nodes into the page or run site JS.
function readMarkup(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  // Next can stream metadata outside <head>. An SVG's accessible title is not the page title.
  return {
    titles: Array.from(doc.querySelectorAll('title'))
      .filter((node) => node.namespaceURI === 'http://www.w3.org/1999/xhtml')
      .map((node) => node.textContent ?? ''),
    descriptions: Array.from(
      doc.querySelectorAll('meta[name="description" i]'),
      (node) => node.getAttribute('content') ?? '',
    ),
    missingAlt: doc.querySelector('img:not([alt])') !== null,
    // Compare literal attributes. A <base> tag must not make a relative URL look absolute.
    canonicals: Array.from(
      doc.querySelectorAll('link[rel~="canonical" i]'),
      (node) => node.getAttribute('href') ?? '',
    ),
    alternates: Array.from(doc.querySelectorAll('link[rel~="alternate" i][hreflang]'), (node) => ({
      language: (node.getAttribute('hreflang') ?? '').trim().toLowerCase(),
      href: node.getAttribute('href') ?? '',
    })),
    structured: Array.from(doc.scripts)
      .filter((node) => node.type.split(';')[0].trim().toLowerCase() === 'application/ld+json')
      .map((node) => node.textContent ?? ''),
  }
}

const text = z.string().trim().min(1)
const publisher = z.object({
  '@type': z.literal('Organization'),
  name: text,
  url: text,
})
const common = z.object({
  '@context': z.literal('https://schema.org'),
  inLanguage: text,
  publisher,
})
const structuredPage = z.discriminatedUnion('@type', [
  common.extend({ '@type': z.literal('WebSite'), name: text, url: text }),
  common.extend({
    '@type': z.enum(['Article', 'NewsArticle']),
    headline: text,
    mainEntityOfPage: text,
    // src/site/jsonLd.ts omits dates for materials without a publication or edit date.
    datePublished: z.iso.datetime({ offset: true }).optional(),
    dateModified: z.iso.datetime({ offset: true }).optional(),
  }),
])

/** Match the schema emitted by src/site/jsonLd.ts. Also check extra JSON-LD blocks for syntax. */
function validSchema(blocks: string[], expected: ExpectedPage) {
  const url = new URL(expected.url)
  let matches = 0
  for (const block of blocks) {
    let data: unknown
    try {
      data = JSON.parse(block) as unknown
    } catch {
      return false
    }
    const nodes: readonly unknown[] = Array.isArray(data) ? data : [data]
    if (!nodes.length) return false
    for (const node of nodes) {
      if (!node || typeof node !== 'object' || Array.isArray(node)) return false
      if (!expected.schema || !('@type' in node) || node['@type'] !== expected.schema) continue
      const parsed = structuredPage.safeParse(node)
      if (!parsed.success) return false
      const page = parsed.data
      if (page.publisher.url !== url.origin || page.inLanguage !== url.pathname.split('/')[1])
        return false
      const address = page['@type'] === 'WebSite' ? page.url : page.mainEntityOfPage
      if (address !== expected.url) return false
      matches++
    }
  }
  return expected.schema === undefined || matches === 1
}

export async function inspectPage(
  page: Page,
  html: string,
  expected: ExpectedPage,
): Promise<Inspection> {
  const data = await page.evaluate(readMarkup, html)
  const problems: Inspection['problems'] = []
  const title = data.titles.length === 1 ? data.titles[0].replace(/\s+/gu, ' ').trim() : ''
  if (!title) problems.push('title')
  if (data.descriptions.length !== 1 || !data.descriptions[0].trim()) problems.push('description')
  if (data.missingAlt) problems.push('alt')
  if (data.canonicals.length !== 1 || data.canonicals[0] !== expected.url)
    problems.push('canonical')

  const required = Object.entries(expected.alternates)
  const actual = new Map(data.alternates.map(({ language, href }) => [language, href]))
  if (
    actual.size !== data.alternates.length ||
    actual.size !== required.length ||
    required.some(([language, href]) => actual.get(language.toLowerCase()) !== href)
  )
    problems.push('hreflang')
  if (!validSchema(data.structured, expected)) problems.push('schema')
  return { title, problems }
}

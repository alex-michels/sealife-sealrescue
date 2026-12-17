import { z } from 'zod'
import { contentSite, contentTypes } from '../content/contentTypes'
import { locales, type RouteLocale } from '../i18n/config'
import { titleFieldFor } from '../i18n/translated'
import { centerSlug } from '../rescue/directory'
import type { SiteId } from '../site/config'
import { AgentError, type AgentCMSClient } from './cmsClient'
import { seoPath } from './seoReport'

export type SeoGroup = {
  site: SiteId
  path: string
  locales: readonly RouteLocale[]
  schema?: 'WebSite' | 'Article' | 'NewsArticle'
}

const collections = ['content', 'species', 'games', 'quizzes', 'rescue-centers'] as const
type Collection = (typeof collections)[number]
const limit = 100
const maxDocuments = 2_000

const titles = z.partialRecord(z.enum(locales), z.string().nullable())
const document = z.object({
  id: z.int().positive(),
  slug: z.string().regex(/^[A-Za-z0-9_-]+$/),
  _status: z.literal('published'),
  type: z.enum(Object.keys(contentTypes)).optional(),
  title: titles.optional(),
  name: titles.optional(),
})
const result = z.object({
  docs: z.array(document).max(limit),
  limit: z.literal(limit),
  page: z.int().positive(),
  totalDocs: z.int().nonnegative(),
  totalPages: z.int().nonnegative(),
  hasNextPage: z.boolean(),
  nextPage: z.int().positive().nullable(),
})

function requestPath(collection: Collection, page: number) {
  const query = new URLSearchParams({
    locale: 'all',
    'fallback-locale': 'none',
    depth: '0',
    draft: 'false',
    'where[_status][equals]': 'published',
    sort: 'id',
    page: String(page),
    limit: String(limit),
    'select[id]': 'true',
    'select[slug]': 'true',
    'select[_status]': 'true',
  })
  if (collection === 'content') query.set('select[type]', 'true')
  if (collection !== 'rescue-centers') query.set(`select[${titleFieldFor[collection]}]`, 'true')
  return `/api/${collection}?${query}`
}

function groupFor(collection: Collection, doc: z.infer<typeof document>): SeoGroup | null {
  const path = collection === 'content' ? `/${doc.slug}` : `/${collection}/${doc.slug}`
  if (!seoPath.safeParse(path).success) throw new AgentError('seo_inventory_invalid_path')
  // Emergency contacts stay visible even when the localized description is missing.
  if (collection === 'rescue-centers') {
    if (!centerSlug(doc.slug)) throw new AgentError('seo_inventory_invalid_path')
    return { site: 'sealrescue', path, locales }
  }

  const labels = doc[titleFieldFor[collection]]
  if (!labels || (collection === 'content' && !doc.type)) {
    throw new AgentError('seo_inventory_invalid_document')
  }
  // Same presence test as translatedWhere: a non-null, non-empty localized title/name.
  const available = locales.filter((locale) => labels[locale])
  if (!available.length) return null
  const group: SeoGroup = { site: contentSite, path, locales: available }
  if (collection === 'content') group.schema = doc.type === 'news' ? 'NewsArticle' : 'Article'
  return group
}

/** Read the published projection independently of the sitemap so missing entries are detectable. */
export async function publishedPages(client: Pick<AgentCMSClient, 'request'>): Promise<SeoGroup[]> {
  const groups: SeoGroup[] = []
  let remaining = maxDocuments
  for (const collection of collections) {
    const slugs = new Set<string>()
    let lastID = 0
    let total: number | undefined
    for (let page = 1; ; page++) {
      let raw: unknown
      try {
        raw = await client.request(requestPath(collection, page))
      } catch {
        throw new AgentError('seo_inventory_request_failed')
      }
      const parsed = result.safeParse(raw)
      if (!parsed.success) throw new AgentError('seo_inventory_invalid_response')
      const data = parsed.data
      total ??= data.totalDocs
      if (total > remaining) throw new AgentError('seo_inventory_limit')

      const pages = Math.ceil(total / limit)
      const more = page < pages
      // Payload's Postgres adapter may report either 0 or 1 page for an empty result.
      if (
        data.page !== page ||
        data.totalDocs !== total ||
        (data.totalPages !== pages && !(total === 0 && data.totalPages === 1)) ||
        data.docs.length !== Math.min(limit, total - (page - 1) * limit) ||
        data.hasNextPage !== more ||
        data.nextPage !== (more ? page + 1 : null)
      ) {
        throw new AgentError('seo_inventory_incomplete')
      }
      for (const doc of data.docs) {
        if (doc.id <= lastID || slugs.has(doc.slug)) {
          throw new AgentError('seo_inventory_incomplete')
        }
        lastID = doc.id
        slugs.add(doc.slug)
        const group = groupFor(collection, doc)
        if (group) groups.push(group)
      }
      if (!more) break
    }
    remaining -= total
  }
  return groups
}

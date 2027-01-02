import { createHash } from 'node:crypto'
import type { Payload, Where } from 'payload'
import { contentSite } from '../content/contentTypes'
import type { Locale } from '../i18n/config'
import { titleFieldFor, translatedWhere } from '../i18n/translated'
import { centerSlug } from '../rescue/directory'
import type { SiteId } from '../site/config'
import { legalSlugs } from '../site/legalRoutes'
import { sectionsForSite } from '../site/sections'

const collections = ['content', 'games', 'quizzes', 'species', 'rescue-centers'] as const
type CatalogKind = (typeof collections)[number]
export type Kind = CatalogKind | 'section'
export type SearchScope = { site: SiteId; locale: Locale }
export type IndexDocument = { id: string; title: string; body: string }
export type SearchItem = { href: string; title: string; kind: Kind }
export type Entry = { document: IndexDocument; item: SearchItem }

const blocked = new Set<string>([
  ...legalSlugs,
  'support',
  'search',
  'daily',
  'generators',
  'not-found',
  'styleguide',
  'shop',
  'products',
  'merch',
])
const validSlug = /^[a-zA-Z0-9_-]{1,200}$/
const pageSize = 100
const maxDocuments = 20_000
const clean = (value?: string | null) => value?.trim().replace(/\s+/gu, ' ') ?? ''

/** Read visible text nodes only. Ignore uploads, URLs, custom block payloads and references. */
export function publicText(root: unknown): string {
  const stack: unknown[] = [root],
    parts: string[] = []
  let size = 0,
    steps = 0
  while (stack.length && size < 16000 && ++steps < 5000) {
    const node = stack.pop()
    if (!node || typeof node !== 'object' || !('type' in node)) continue
    if (node.type === 'text' && 'text' in node && typeof node.text === 'string') {
      const text = clean(node.text.slice(0, 16000))
      if (!text || /@|https?:\/\//i.test(text)) continue
      parts.push(text)
      size += text.length + 1
    } else if (
      ['root', 'paragraph', 'heading', 'quote', 'list', 'listitem', 'link', 'autolink'].includes(
        String(node.type),
      ) &&
      'children' in node &&
      Array.isArray(node.children)
    ) {
      for (let i = Math.min(node.children.length, 5000 - stack.length) - 1; i >= 0; i--)
        stack.push(node.children[i])
    }
  }
  return parts.join(' ').slice(0, 16000)
}

type Row = {
  id: number
  slug: string
  _status?: string | null
  name?: string | null
  title?: string | null
  country?: string | null
  region?: string | null
  latin?: string | null
  excerpt?: string | null
  body?: { root: unknown } | null
  description?: unknown
  how?: string | null
}

function entry(
  scope: SearchScope,
  kind: Kind,
  id: number,
  slug: string,
  title: string,
  text: string,
): Entry {
  const prefix = kind === 'content' || kind === 'section' ? '' : kind + '/'
  const href = `/${scope.locale}/${prefix}${slug}`
  const body = clean(text).slice(0, 18000)
  // The public projection, locale, site and canonical path must all match again at read time.
  const stamp = createHash('sha256')
    .update(JSON.stringify([scope.site, href, title, body]))
    .digest('hex')
  return { document: { id: `${kind}_${id}_${stamp}`, title, body }, item: { kind, href, title } }
}

export function projectRow(scope: SearchScope, kind: CatalogKind, row: Row): Entry | null {
  const { site } = scope
  if (
    row._status !== 'published' ||
    !Number.isSafeInteger(row.id) ||
    row.id <= 0 ||
    !validSlug.test(row.slug)
  )
    return null
  if (kind === 'rescue-centers') {
    if (site !== 'sealrescue' || !centerSlug(row.slug) || !clean(row.name)) return null
    // No telephone, email, coordinates, contact assurances or untranslated blurbs.
    return entry(
      scope,
      kind,
      row.id,
      row.slug,
      clean(row.name),
      [row.country, row.region].filter(Boolean).join(' '),
    )
  }
  if (site !== contentSite) return null
  if (
    kind === 'content' &&
    (blocked.has(row.slug) || sectionsForSite(site).some((section) => section.slug === row.slug))
  )
    return null
  const title = clean(row[titleFieldFor[kind]])
  if (!title) return null
  const body = [
    row.excerpt,
    row.latin,
    row.region,
    row.how,
    kind === 'quizzes' && typeof row.description === 'string' ? row.description : null,
    publicText(row.body?.root),
  ]
    .filter(Boolean)
    .join(' ')
  return entry(scope, kind, row.id, row.slug, title, body)
}

function sections(scope: SearchScope) {
  return sectionsForSite(scope.site)
    .filter((s) => !s.mockBacked && validSlug.test(s.slug))
    .map((s, i) =>
      entry(scope, 'section', i + 1, s.slug, s.label[scope.locale], s.intro[scope.locale]),
    )
}

function kinds(scope: SearchScope) {
  return collections.filter((kind) =>
    scope.site === contentSite ? kind !== 'rescue-centers' : kind === 'rescue-centers',
  )
}

async function rows(
  payload: Payload,
  kind: CatalogKind,
  scope: SearchScope,
  page: number,
  ids?: number[],
) {
  const conditions: Where[] = [{ _status: { equals: 'published' } }]
  if (kind !== 'rescue-centers') conditions.push(translatedWhere(titleFieldFor[kind]))
  if (ids) conditions.push({ id: { in: ids } })
  const options = {
    locale: scope.locale,
    draft: false,
    fallbackLocale: false,
    overrideAccess: false,
    depth: 0,
    where: { and: conditions },
    limit: pageSize,
    page,
    sort: 'id',
  } as const
  const fields = { id: true, slug: true, _status: true } as const
  // Request only public search fields. In particular this excludes quiz questions and correct answers.
  switch (kind) {
    case 'content':
      return payload.find({
        ...options,
        collection: kind,
        select: { ...fields, title: true, excerpt: true, body: true },
      })
    case 'games':
      return payload.find({
        ...options,
        collection: kind,
        select: { ...fields, title: true, excerpt: true, how: true },
      })
    case 'species':
      return payload.find({
        ...options,
        collection: kind,
        select: { ...fields, name: true, latin: true, region: true, excerpt: true, body: true },
      })
    case 'quizzes':
      return payload.find({
        ...options,
        collection: kind,
        select: { ...fields, title: true, description: true },
      })
    case 'rescue-centers':
      return payload.find({
        ...options,
        collection: kind,
        select: { ...fields, name: true, country: true, region: true },
      })
  }
}

export async function* indexBatches(payload: Payload, scope: SearchScope) {
  yield sections(scope).map((e) => e.document)
  let total = 0
  for (const kind of kinds(scope)) {
    let count: number | undefined,
      last = 0,
      seen = 0
    for (let page = 1; ; page++) {
      const batch = await rows(payload, kind, scope, page)
      count ??= batch.totalDocs
      if (count !== batch.totalDocs || total + count > maxDocuments || batch.page !== page)
        throw Error('Incomplete catalog')
      const records: IndexDocument[] = []
      for (const doc of batch.docs) {
        if (doc.id <= last) throw Error('Unstable catalog')
        last = doc.id
        const item = projectRow(scope, kind, doc)
        if (item) records.push(item.document)
      }
      seen += batch.docs.length
      if (records.length) yield records
      if (!batch.hasNextPage) break
      if (!batch.docs.length || batch.nextPage !== page + 1 || seen >= count)
        throw Error('Incomplete catalog')
    }
    if (seen !== count) throw Error('Partial catalog')
    total += seen
  }
}

/** A search result is only a ranked hint. Never render results supplied by the search service. */
export async function currentResults(payload: Payload, scope: SearchScope, hints: string[]) {
  const ids = [...new Set(hints)]
  const live = new Map(sections(scope).map((e) => [e.document.id, e.item]))
  for (const kind of kinds(scope)) {
    const request = ids
      .filter((id) => id.startsWith(kind + '_'))
      .map((id) => Number(id.split('_')[1]))
      .filter((n) => Number.isSafeInteger(n) && n > 0 && n <= 2147483647)
    if (!request.length) continue
    const batch = await rows(payload, kind, scope, 1, request)
    for (const doc of batch.docs) {
      const value = projectRow(scope, kind, doc)
      if (value) live.set(value.document.id, value.item)
    }
  }
  return ids.flatMap((id) => live.get(id) ?? [])
}

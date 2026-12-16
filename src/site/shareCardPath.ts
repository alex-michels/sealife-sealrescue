import { createHash } from 'node:crypto'
import type { Locale } from '@/i18n/config'
import type { Content } from '@/payload-types'
import type { ShareCardKind } from './shareCard'
import { sites, siteBaseUrl } from './config'

export const cardCollections = ['content', 'games', 'quizzes'] as const
export type CardCollection = (typeof cardCollections)[number]
export type ShareInput = {
  locale: Locale
  collection: CardCollection
  kind: ShareCardKind
  id: number
  title: string
}

// Bump when the design or fonts change. No text, quiz answers or mutable editor input in URLs.
export function shareCardPath({ locale, collection, kind, id, title }: ShareInput) {
  const key = createHash('sha256')
    .update(JSON.stringify([1, locale, collection, kind, id, title]))
    .digest('hex')
    .slice(0, 16)
  return `/share/${locale}/${collection}/${id}/${key}.png`
}

type Document = Pick<Content, 'id' | 'title' | '_status'> & { type?: Content['type'] }

export function publicCard(locale: Locale, collection: CardCollection, doc: Document) {
  if (doc._status !== 'published' || !doc.title?.trim()) return undefined
  const kind = collection === 'games' ? 'game' : collection === 'quizzes' ? 'quiz' : doc.type
  if (!kind || kind === 'page') return undefined
  const input: ShareInput = { locale, collection, kind, id: doc.id, title: doc.title }
  const path = shareCardPath(input)
  return {
    ...input,
    path,
    url: siteBaseUrl(sites.sealife) + path,
    alt: `${sites.sealife.brand[locale]} · ${doc.title}`,
  }
}

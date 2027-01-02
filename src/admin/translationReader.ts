import type { PayloadRequest } from 'payload'
import type { Locale } from '../i18n/config'
import { catalogComparison } from '../content/translationReview'
import { provenanceMarks } from '../content/provenance'
import {
  compareTranslations,
  contentBaselineHash,
  type TranslationCollection,
} from '../content/translationDiff'
import type { Content } from '../payload-types'

export const translationStates = ['missing', 'stale', 'review', 'current'] as const
export type TranslationState = (typeof translationStates)[number]

function access({ user }: PayloadRequest) {
  if (!user || !['admin', 'editor', 'translator'].includes(user.role))
    throw new Error('staff_required')
  return { user, overrideAccess: false as const, depth: 0, fallbackLocale: false as const }
}

// Only the list projection crosses the query boundary. Shared slugs keep RU-only items discoverable.
export async function listTranslations(
  req: PayloadRequest,
  collection: TranslationCollection,
  page: number,
  status?: TranslationState,
) {
  const result = await req.payload.find({
    ...access(req),
    collection,
    locale: 'en',
    draft: true,
    select: {
      slug: true,
      _status: true,
      translationStatus: true,
    },
    where: status ? { translationStatus: { equals: status } } : undefined,
    sort: ['-updatedAt', '-id'],
    limit: 20,
    page,
  })
  return {
    totalPages: result.totalPages,
    docs: result.docs.map((doc) => ({
      id: doc.id,
      slug: doc.slug,
      published: doc._status === 'published',
      status:
        'translationStatus' in doc
          ? translationStates.find((state) => state === doc.translationStatus)
          : undefined,
    })),
  }
}

function marks(
  language: Locale,
  doc: { provenance?: Content['provenance']; aiGenerated?: boolean | null },
) {
  return provenanceMarks(language, doc.provenance, doc.aiGenerated).map((mark) => mark.label)
}

export async function readTranslation(
  req: PayloadRequest,
  collection: TranslationCollection,
  id: number,
  language: Locale,
) {
  // Local API builds a separate request per locale. Passing the same mutable req into concurrent
  // localized operations could make one query observe the other query's locale.
  const read = (locale: Locale) =>
    req.payload.findByID({
      ...access(req),
      collection,
      id,
      locale,
      draft: true,
      disableErrors: true,
    })
  const [en, ru] = await Promise.all([read('en'), read('ru')])
  if (!en || !ru) return null
  const hash = collection === 'content' && contentBaselineHash(en)
  const versions = hash
    ? await req.payload.findVersions({
        ...access(req),
        collection: 'content',
        locale: 'en',
        where: { parent: { equals: id } },
        sort: ['-createdAt', '-id'],
        limit: 40,
      })
    : null
  return {
    slug: en.slug,
    published: en._status === 'published',
    comparison:
      collection !== 'content'
        ? catalogComparison(collection, { ...en }, { ...ru })
        : compareTranslations(
            collection,
            en,
            ru,
            versions?.docs.map((doc) => doc.version),
          ),
    enMarks: 'provenance' in en || 'aiGenerated' in en ? marks(language, en) : [],
    ruMarks: 'provenance' in ru || 'aiGenerated' in ru ? marks(language, ru) : [],
  }
}

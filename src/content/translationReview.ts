import { createHash } from 'node:crypto'
import { z } from 'zod'
import { compareTranslations, type TranslationCollection } from './translationDiff'

export type Catalog = Exclude<TranslationCollection, 'content'>
export type LocalizedRecord = Record<string, unknown>
const digest = z.string().regex(/^[a-f0-9]{64}$/)
const stamp = z.strictObject({
  sourceHash: digest.nullable(),
  targetHash: digest,
  translatedAt: z.iso.datetime({ offset: true }),
  reviewedBy: z.int().positive().nullable(),
  reviewedAt: z.iso.datetime({ offset: true }).nullable(),
})
export type CatalogStamp = z.infer<typeof stamp>
type State = 'current' | 'stale' | 'review' | 'missing' | null

// Reuse the staff comparison's field allowlist, including nested choices. Always hash
// each side on its own. A missing RU row must not change the EN fingerprint.
export function localeRevision(catalog: Catalog, record: unknown, language: 'ru' | 'en') {
  const rows =
    language === 'en'
      ? compareTranslations(catalog, record, null).rows
      : compareTranslations(catalog, null, record).rows
  const parts = rows.filter((row) => row[language]).map((row) => [row.field, row[language]])
  if (!parts.length) return null
  return createHash('sha256')
    .update(JSON.stringify([catalog, parts]))
    .digest('hex')
}

export function asStamp(value: unknown) {
  const result = stamp.safeParse(value)
  return result.success ? result.data : null
}

export function catalogReview(options: {
  catalog: Catalog
  en: LocalizedRecord
  ru: LocalizedRecord
  prior: unknown
  reviewer?: number
  now: string
  targetSave: boolean
}): { status: State; stamp: CatalogStamp | null; complete: boolean } {
  const { catalog, en, ru, reviewer, now, targetSave } = options
  const prior = asStamp(options.prior)
  const sourceHash = localeRevision(catalog, en, 'en')
  const targetHash = localeRevision(catalog, ru, 'ru')
  const { rows, status } = compareTranslations(catalog, en, ru)
  if (!targetHash) return { status: sourceHash ? 'missing' : null, stamp: null, complete: false }
  const complete =
    !!sourceHash &&
    status !== 'noSource' &&
    status !== 'missing' &&
    rows.every((row) => Boolean(row.en) === Boolean(row.ru))
  const accepted = complete && targetSave && reviewer !== undefined
  const changed = targetHash !== prior?.targetHash
  const retain = !changed && !!prior
  // A no-op save, shared-field edit or EN change cannot rebase or approve a translation.
  const next: CatalogStamp | null =
    accepted || (targetSave && changed)
      ? {
          sourceHash,
          targetHash,
          translatedAt: retain ? prior.translatedAt : now,
          reviewedAt: accepted ? now : null,
          reviewedBy: accepted ? reviewer : null,
        }
      : retain
        ? prior
        : null
  let nextState: State = 'review'
  if (!sourceHash || status === 'noSource') nextState = null
  else if (status === 'missing') nextState = 'missing'
  else if (next?.sourceHash && next.sourceHash !== sourceHash) nextState = 'stale'
  else if (complete && next?.sourceHash === sourceHash && next.reviewedAt && next.reviewedBy)
    nextState = 'current'
  return { status: nextState, stamp: next, complete }
}

export function catalogComparison(catalog: Catalog, en: LocalizedRecord, ru: LocalizedRecord) {
  const comparison = compareTranslations(catalog, en, ru)
  const stored = asStamp(en.translationReview)
  const { status, stamp } = catalogReview({
    catalog,
    en,
    ru,
    prior: stored,
    targetSave: false,
    now: '',
  })
  if (status) comparison.status = status
  if (stamp?.translatedAt) comparison.translatedAt = stamp.translatedAt
  if (status === 'stale') comparison.baseline = 'unavailable'
  return comparison
}

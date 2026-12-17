import { z } from 'zod'
import { titleFieldFor } from '../i18n/translated'
import { coverageOf, sourceHashOf, TRANSLATED_FIELDS, type LocaleState } from './localeStatus'

export const translationCollections = [
  'content',
  'species',
  'quizzes',
  'games',
  'rescue-centers',
] as const
export type TranslationCollection = (typeof translationCollections)[number]

type Fields = Record<string, unknown>
type Comparison = {
  rows: Array<{ field: string; en: string; ru: string; previous?: string; changed?: boolean }>
  status: LocaleState | 'noSource' | 'unknown'
  baseline: 'matched' | 'unavailable' | 'none'
  translatedAt?: string
}

function isObject(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const fields = (value: unknown): Fields => (isObject(value) ? value : {})
const entries = (value: unknown): Fields[] => (Array.isArray(value) ? value.filter(isObject) : [])

// Keep inline runs together. Never serialize link destinations, upload data or arbitrary node fields.
function plain(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  const parts: string[] = []
  function visit(node: Fields, depth: number) {
    if (depth > 64) return
    if (node.type === 'linebreak' || node.type === 'tab') parts.push(' ')
    if ((node.type === 'text' || !node.type) && typeof node.text === 'string') parts.push(node.text)
    for (const child of entries(node.children)) visit(child, depth + 1)
    if (['paragraph', 'heading', 'listitem', 'quote'].includes(String(node.type))) parts.push(' ')
  }
  visit(fields(fields(value).root), 0)
  return parts.join('').replace(/\s+/gu, ' ').trim()
}

// Payload localizes the values inside these arrays. Their row IDs are shared across languages.
// Leave unkeyed, ambiguous and one-sided items separate instead of guessing by position.
function uniqueRows(rows: Fields[]) {
  const index = new Map<unknown, Fields | undefined>()
  for (const row of rows) {
    const id = row.id
    if ((typeof id === 'string' && id.trim()) || Number.isSafeInteger(id)) {
      index.set(id, index.has(id) ? undefined : row)
    }
  }
  return index
}

function pairs(en: unknown, ru: unknown): Array<[Fields, Fields]> {
  const source = entries(en)
  const target = entries(ru)
  const left = uniqueRows(source)
  const right = uniqueRows(target)
  const used = new Set<Fields>()
  const result: Array<[Fields, Fields]> = []
  for (const row of source) {
    const match = left.get(row.id) === row ? right.get(row.id) : undefined
    if (match) used.add(match)
    result.push([row, match ?? {}])
  }
  for (const row of target) if (!used.has(row)) result.push([{}, row])
  return result
}

function tracking(source: Fields) {
  const row = entries(source.localeStatus).find((entry) => entry.locale === 'ru')
  const hash = row?.sourceHash
  const valid = typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash) && !!plain(source.title)
  const current = valid && sourceHashOf(source) === hash
  return { row, current, baselineHash: valid && !current ? hash : undefined }
}

/** Only fetch EN version history when the translation actually references a different revision. */
export function contentBaselineHash(en: unknown): string | undefined {
  return tracking(fields(en)).baselineHash
}

export function compareTranslations(
  collection: TranslationCollection,
  en: unknown,
  ru: unknown,
  versions: readonly unknown[] = [],
): Comparison {
  const source = fields(en)
  const target = fields(ru)
  const result: Comparison = { rows: [], status: 'unknown', baseline: 'none' }
  const add = (a: Fields, b: Fields, names: readonly string[], prefix = '') => {
    for (const name of names) {
      result.rows.push({ field: prefix + name, en: plain(a[name]), ru: plain(b[name]) })
    }
  }

  if (collection === 'rescue-centers') {
    // Optional localized fields can be added independently of the comparison screen.
    // Never infer a translation from the shared name, phone number, address or URL.
    const extraFields = ['operatingHours', 'serviceArea'].filter(
      (key) => Object.hasOwn(source, key) || Object.hasOwn(target, key),
    )
    add(source, target, ['description', ...extraFields])
    const hasSource = result.rows.some((row) => row.en)
    const hasTranslation = result.rows.some((row) => row.ru)
    if (hasSource && !hasTranslation) result.status = 'missing'
    else if (!hasSource && hasTranslation) result.status = 'noSource'
    else if (result.rows.some((row) => Boolean(row.en) !== Boolean(row.ru)))
      result.status = 'review'
    return result
  }

  const primary = titleFieldFor[collection]
  if (!plain(source[primary])) result.status = 'noSource'
  else if (!plain(target[primary])) result.status = 'missing'

  if (collection === 'content') {
    const { row, current, baselineHash } = tracking(source)
    const date = z.iso.datetime({ offset: true }).safeParse(row?.translatedAt)
    if (date.success) result.translatedAt = date.data
    if (result.status === 'unknown') {
      if (baselineHash) result.status = 'stale'
      else if (coverageOf(source, target) !== 'full') result.status = 'review'
      else if (current && row?.status === 'current') result.status = 'current'
      else if (row) result.status = 'review'
    }

    const previous = baselineHash
      ? versions.find((v): v is Fields => isObject(v) && sourceHashOf(v) === baselineHash)
      : undefined
    if (baselineHash) result.baseline = previous ? 'matched' : 'unavailable'
    for (const field of TRANSLATED_FIELDS) {
      const pair = { field, en: plain(source[field]), ru: plain(target[field]) }
      if (!previous) {
        result.rows.push(pair)
        continue
      }
      // Match the exact representation hashed by sourceHashOf, including Lexical formatting.
      const changed =
        JSON.stringify(previous[field] ?? null) !== JSON.stringify(source[field] ?? null)
      result.rows.push({ ...pair, changed, ...(changed && { previous: plain(previous[field]) }) })
    }
    // Metadata is localized, but changing it alone does not invalidate a content translation.
    add(fields(source.seo), fields(target.seo), ['metaTitle', 'metaDescription'], 'seo.')
  } else if (collection === 'species') {
    add(source, target, ['name', 'region', 'size', 'excerpt', 'body'])
    pairs(source.facts, target.facts).forEach(([a, b], i) => {
      add(a, b, ['text'], `facts[${i + 1}].`)
    })
  } else if (collection === 'quizzes') {
    add(source, target, ['title', 'description'])
    pairs(source.questions, target.questions).forEach(([a, b], i) => {
      const prefix = `questions[${i + 1}].`
      add(a, b, ['question'], prefix)
      pairs(a.options, b.options).forEach(([x, y], j) => {
        add(x, y, ['text'], `${prefix}options[${j + 1}].`)
      })
      add(a, b, ['explanation'], prefix)
    })
  } else if (collection === 'games') {
    add(source, target, ['title', 'excerpt', 'how'])
  }
  return result
}

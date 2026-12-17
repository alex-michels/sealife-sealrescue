import { createHash } from 'node:crypto'
import { z } from 'zod'
import { topicSlugs } from '../content/topics'
import type { AgentProposal } from '../payload-types'
import manifest from './editorialManifest.json'

const text = z.string().trim().min(1).max(5000)
const bilingual = z.strictObject({ en: text, ru: text })
const slug = z
  .string()
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
const url = z
  .url({ protocol: /^https$/ })
  .max(2048)
  .refine((value) => {
    const parsed = new URL(value)
    return !parsed.username && !parsed.password && !parsed.port
  })
const checkedAt = z.iso.date().refine((day) => day <= new Date().toISOString().slice(0, 10))
const article = z
  .strictObject({
    slug,
    topics: z.array(z.enum(topicSlugs)).min(1),
    title: bilingual,
    summary: bilingual,
    paragraphs: z
      .array(bilingual.extend({ sourceIds: z.array(text).min(1) }))
      .min(1)
      .max(40),
    sources: z
      .array(
        z.strictObject({
          id: text,
          title: text,
          url,
          checkedAt,
          confidence: z.number().min(0).max(1),
        }),
      )
      .min(1),
  })
  .refine((record) => {
    const ids = new Set(record.sources.map((source) => source.id))
    const citations = new Set(record.paragraphs.flatMap((p) => p.sourceIds))
    return (
      ids.size === record.sources.length &&
      ids.size === citations.size &&
      [...citations].every((id) => ids.has(id))
    )
  }, 'Citations must match the source list exactly')

const center = z.strictObject({
  slug,
  name: text,
  country: z.string().regex(/^[A-Z]{2}$/),
  region: text,
  website: url,
  phone: text.optional(),
  address: text.optional(),
  description: bilingual,
  status: z.literal('needs_check'),
  sources: z.array(url).min(1),
  checkedAt,
  confidence: z.enum(['medium', 'high']),
  rationale: text,
})
export const entrySchema = z.union([article, center])
export type Entry = z.infer<typeof entrySchema>
export function citations(entry: Entry) {
  return 'paragraphs' in entry
    ? entry.sources.map(({ url, checkedAt }) => ({ url, checkedAt }))
    : entry.sources.map((url) => ({ url, checkedAt: entry.checkedAt }))
}

// Parse first: Zod gives the same property order after a PostgreSQL jsonb round trip.
// A queue entry must exactly match a record shipped and reviewed in this revision.
export function fingerprint(value: unknown) {
  return createHash('sha256')
    .update(JSON.stringify(entrySchema.parse(value)))
    .digest('hex')
}

export function packProposal(entry: Entry, ids: number[]) {
  const digest = fingerprint(entry)
  if ((manifest as Record<string, string>)[entry.slug] !== digest)
    throw Error('Entry is outside the release manifest')
  const sources = citations(entry)
  if (
    new Set(sources.map((s) => s.url)).size !== sources.length ||
    sources.length !== ids.length ||
    new Set(ids).size !== ids.length
  )
    throw Error('Invalid source mapping')
  const isArticle = 'paragraphs' in entry
  return {
    summary: `[editorial-v1/${digest}] ${isArticle ? entry.title.en : entry.name}`,
    proposalType: 'other' as const,
    targetCollection: isArticle ? ('content' as const) : ('rescue-centers' as const),
    diff: { editorialEntry: { from: null, to: entry } },
    evidence: {
      format: 'editorial-v1',
      sources: sources.map((s, i) => ({ ...s, sourceId: ids[i] })),
    },
    sources: ids,
    // Preserve qualitative confidence on center candidates. It is not a verification score.
    confidence: isArticle ? Math.min(...entry.sources.map((s) => s.confidence)) : null,
  }
}

export function isPack(doc: AgentProposal) {
  return (
    doc.proposalType === 'other' &&
    doc.evidence &&
    typeof doc.evidence === 'object' &&
    !Array.isArray(doc.evidence) &&
    doc.evidence.format === 'editorial-v1'
  )
}

export function readPack(doc: AgentProposal) {
  const entry = z
    .strictObject({ editorialEntry: z.strictObject({ from: z.null(), to: entrySchema }) })
    .parse(doc.diff).editorialEntry.to
  const ids = doc.sources.map((source) => (typeof source === 'number' ? source : source.id))
  const expected = packProposal(entry, ids)
  const evidence = z
    .object({
      sources: z.array(z.strictObject({ url, checkedAt, sourceId: z.number().int().positive() })),
    })
    .parse(doc.evidence)
  if (
    !isPack(doc) ||
    doc.targetId != null ||
    doc.summary !== expected.summary ||
    doc.targetCollection !== expected.targetCollection ||
    doc.confidence !== expected.confidence ||
    JSON.stringify(evidence.sources) !== JSON.stringify(expected.evidence.sources)
  )
    throw Error('Mismatched editorial proposal')
  return { entry, ids }
}

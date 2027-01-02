import { createHash } from 'node:crypto'
import { z } from 'zod'
import { silhouetteCues } from '../content/quiz'
import { topicSlugs } from '../content/topics'
import type { AgentProposal } from '../payload-types'
import { phoneLink } from '../rescue/directory'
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
  phone: text
    .refine((value) => phoneLink(value) !== null, 'Confirm the dial link or omit the phone')
    .optional(),
  address: text.optional(),
  description: bilingual,
  status: z.literal('needs_check'),
  sources: z.array(url).min(1),
  checkedAt,
  confidence: z.enum(['medium', 'high']),
  rationale: text,
})
const question = z.strictObject({
  question: bilingual,
  options: z
    .array(z.strictObject({ text: bilingual, isCorrect: z.boolean() }))
    .min(2)
    .max(6)
    .refine(
      (values) =>
        (['en', 'ru'] as const).every(
          (locale) =>
            new Set(values.map((o) => o.text[locale].toLowerCase())).size === values.length,
        ),
      'Duplicate option',
    )
    .refine((values) => values.filter((option) => option.isCorrect).length === 1),
  explanation: bilingual,
  source: z.strictObject({
    title: text,
    url,
    checkedAt,
    confidence: z.number().min(0).max(1),
  }),
})
const quiz = z
  .strictObject({
    slug,
    format: z.literal('myth'),
    title: bilingual,
    description: bilingual,
    questions: z.array(question).min(1).max(20),
  })
  .refine(
    (quiz) =>
      quiz.questions.every(
        ({ options }) =>
          options.length === 2 &&
          options[0].text.en === 'Myth' &&
          options[0].text.ru === 'Миф' &&
          options[1].text.en === 'Fact' &&
          options[1].text.ru === 'Правда',
      ),
    'Use the same myth and fact options in both languages',
  )
const speciesQuiz = z.strictObject({
  slug,
  format: z.literal('species'),
  title: bilingual,
  description: bilingual,
  questions: z
    .array(question.extend({ cue: z.enum(silhouetteCues) }))
    .min(1)
    .max(20),
})
export const entrySchema = z.union([article, center, quiz, speciesQuiz])
export type Entry = z.infer<typeof entrySchema>
export function citations(entry: Entry) {
  if ('questions' in entry) {
    // One source relationship per URL. Keep the oldest date in the summary, all dates in the diff.
    const dates = new Map<string, string>()
    for (const { source } of entry.questions) {
      const previous = dates.get(source.url)
      if (!previous || previous > source.checkedAt) dates.set(source.url, source.checkedAt)
    }
    return Array.from(dates, ([url, checkedAt]) => ({ url, checkedAt }))
  }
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
  const targetCollection =
    'paragraphs' in entry ? 'content' : 'questions' in entry ? 'quizzes' : 'rescue-centers'
  const confidence =
    'paragraphs' in entry
      ? Math.min(...entry.sources.map((s) => s.confidence))
      : 'questions' in entry
        ? Math.min(...entry.questions.map((q) => q.source.confidence))
        : null
  return {
    summary: `[editorial-v1/${digest}] ${'title' in entry ? entry.title.en : entry.name}`,
    proposalType: 'other' as const,
    targetCollection,
    diff: { editorialEntry: { from: null, to: entry } },
    evidence: {
      format: 'editorial-v1',
      sources: sources.map((s, i) => ({ ...s, sourceId: ids[i] })),
    },
    sources: ids,
    // Preserve qualitative confidence on center candidates. It is not a verification score.
    confidence,
  } as const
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

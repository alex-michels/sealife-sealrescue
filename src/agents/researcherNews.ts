import { createHash } from 'node:crypto'
import { z } from 'zod'
import { AgentError } from './cmsClient'
import type { SourceSnapshot } from './researcherContract'
import { allowedSources, sourceURL, type ResearchSource } from './sourcePolicy'

const DAY = 86_400_000
const digest = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex')
const centreSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  slug: z.string().nullish(),
  country: z.string().nullish(),
  website: z.string().nullish(),
})
const newsOutput = z
  .strictObject({
    schemaVersion: z.literal(1),
    proposalType: z.literal('news_draft'),
    locale: z.literal('en'),
    targetId: z.string().regex(/^[1-9]\d{0,15}$/),
    sourceId: z.number().int().positive(),
    snapshotHash: z.string().regex(/^[a-f0-9]{64}$/),
    eventDate: z.iso.date(),
    quote: z.string().min(1).max(240),
    confidence: z.number().min(0).max(1),
  })
  .nullable()

export function researcherNewsJSONSchema(): object {
  return z.toJSONSchema(newsOutput, { target: 'draft-2020-12' })
}

interface NewsInput {
  target: Record<string, unknown> | null
  sources: readonly ResearchSource[]
  snapshots: readonly SourceSnapshot[]
}

function reject(): never {
  // Never include untrusted text, contact data or a full URL in a worker error.
  throw new AgentError('invalid_researcher_news')
}

function checkDates(eventDate: string, checkedAt: string, now: Date) {
  if (!Number.isFinite(now.getTime()) || !z.iso.datetime().safeParse(checkedAt).success) reject()
  const checked = Date.parse(checkedAt)
  const age = now.getTime() - checked
  const event = Date.parse(eventDate)
  const today = Math.floor(now.getTime() / DAY) * DAY
  if (age < 0 || age > DAY || event > checked || today - event > 30 * DAY) reject()
}

function checkURL(source: ResearchSource, website: unknown) {
  const url = sourceURL(source.url)
  // Only a public permalink can be retained. Do not copy query strings, tokens or contacts.
  let path: string
  try {
    path = decodeURIComponent(url.pathname)
  } catch {
    return reject()
  }
  const withoutDates = path.replace(/\b\d{4}-\d\d-\d\d\b/g, '')
  if (
    url.search ||
    /[\s\\]/u.test(source.url) ||
    !url.hostname.includes('.') ||
    /[%@+\p{C}]|(?:\d[ ().-]*){7}|\b(?:mailto|tel|sms):/iu.test(withoutDates)
  )
    reject()
  if (source.type === 'official') {
    if (typeof website !== 'string') reject()
    const host = (address: URL) => address.hostname.replace(/^www\./, '')
    if (host(url) !== host(sourceURL(website))) reject()
  } else if (source.type !== 'news') reject()
}

// A deliberately small English vocabulary avoids arbitrary generated prose and personal details.
const animalEvent = new RegExp(
  [
    /^(?:rescued|admitted|treated|rehabilitated|released|transferred|returned|took in) /,
    /(?:a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|[1-9]\d{0,2}) /,
    /(?:(?:injured|orphaned|stranded|rescued|rehabilitated|young|adult|juvenile|sick|entangled) ){0,2}/,
    /(?:(?:grey|gray|harbour|harbor|common|ringed|harp|fur|elephant|monk) )?/,
    /(?:seal|sea lion)(?:s| pups?)?(?: (?:back )?(?:to|into) the (?:wild|sea|ocean))?$/,
  ]
    .map((part) => part.source)
    .join(''),
)
const centreEvent =
  /^(?:opened|reopened|closed) (?:a|an|its|the) (?:new )?(?:(?:seal|rescue|rehabilitation|visitor) ){0,2}(?:centre|center|hospital|unit|facility)$/

export function checkLead(quote: string, eventDate: string, name: string) {
  if (!/^[\p{L}\p{M} &'’().-]+$/u.test(name) || !name.trim()) reject()
  if (!quote.endsWith('.') || quote.split(/\s+/).length > 25) reject()
  const date = new Date(eventDate)
  const month = date.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' })
  const d = date.getUTCDate()
  const year = date.getUTCFullYear()
  for (const label of [eventDate, month + ' ' + d + ', ' + year, d + ' ' + month + ' ' + year]) {
    const prefix = 'On ' + label + ', ' + name + ' '
    const suffix = ' on ' + label + '.'
    let action: string
    if (quote.startsWith(prefix)) action = quote.slice(prefix.length, -1)
    else if (quote.startsWith(name + ' ') && quote.endsWith(suffix))
      action = quote.slice(name.length + 1, -suffix.length)
    else continue
    if (animalEvent.test(action) || centreEvent.test(action)) return action
  }
  reject()
}

/** M2-T08. A single extractive lead for human review, never a change to the centre. */
export function prepareResearcherNews(output: unknown, input: NewsInput, now = new Date()) {
  const parsed = newsOutput.safeParse(output)
  if (!parsed.success) reject()
  const item = parsed.data
  if (item === null) return null
  const sources = allowedSources(input.sources)
  const source = sources.find((record) => record.id === item.sourceId)
  const matches = input.snapshots.filter((snapshot) => snapshot.sourceId === item.sourceId)
  if (!source || matches.length !== 1 || matches[0].url !== source.url) reject()
  const { checkedAt, text } = matches[0]
  if (digest(text) !== item.snapshotHash) reject()
  // Only the worker sees the full snapshot. Reject ambiguous and mid-sentence extracts here.
  const start = text.indexOf(item.quote)
  if (start < 0 || start !== text.lastIndexOf(item.quote)) reject()
  const before = text.slice(0, start)
  // A line break can also follow a disclaimer or a partial sentence. Accept only
  // familiar standalone headings when there is no sentence boundary.
  const heading =
    /(?:^|\n)(?:(?:latest|recent|centre|center|rescue) )?(?:news|updates?|press releases?)\n$/iu
  if (before && !/[.!?]\s+$/u.test(before) && !heading.test(before)) reject()
  if (!/^(?:\s|$)/u.test(text.slice(start + item.quote.length))) reject()
  return newsSignal(item, input.target, source, checkedAt, now)
}

/** Reconstruct the expected queue record from its short excerpt and current CMS metadata.
 * The full-page fingerprint is only a reference during review. It cannot authenticate the page. */
export function newsSignal(
  output: unknown,
  target: unknown,
  source: ResearchSource,
  checkedAt: string,
  now: Date,
) {
  const item = newsOutput.parse(output)
  const centre = centreSchema.parse(target)
  if (!item || String(centre.id) !== item.targetId || item.sourceId !== source.id) reject()
  checkURL(source, centre.website)
  checkDates(item.eventDate, checkedAt, now)
  checkLead(item.quote, item.eventDate, centre.name)
  const sourceId = source.id
  const confidence = Math.min(
    item.confidence,
    source.trustLevel ?? 0,
    source.type === 'official' ? 0.95 : 0.7,
  )
  const centerHash = digest(
    JSON.stringify([centre.id, centre.name, centre.slug, centre.country, centre.website]),
  )
  const quoteHash = digest(item.quote)
  const citation = {
    sourceId,
    url: source.url,
    type: source.type,
    trustLevel: source.trustLevel,
    checkedAt,
    snapshotHash: item.snapshotHash,
  }
  const signalHash = digest(
    JSON.stringify([centerHash, citation, item.eventDate, quoteHash, confidence]),
  )

  return {
    status: 'pending' as const,
    proposalType: item.proposalType,
    targetCollection: 'content' as const,
    targetId: null,
    summary: item.quote,
    sources: [sourceId],
    confidence,
    diff: {
      lead: { from: null, to: item.quote },
      eventDate: { from: null, to: item.eventDate },
    },
    evidence: {
      kind: 'researcher-news',
      centerId: centre.id,
      centerHash,
      signalHash,
      schemaVersion: item.schemaVersion,
      locale: item.locale,
      sources: [citation],
      claims: [{ field: 'lead', sourceId, quote: item.quote, quoteHash }],
    },
  }
}

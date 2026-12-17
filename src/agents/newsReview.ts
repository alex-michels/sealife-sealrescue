import { isDeepStrictEqual } from 'node:util'
import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import type { PayloadRequest } from 'payload'
import { z } from 'zod'
import { rich } from '../content/rich'
import type { AgentProposal } from '../payload-types'
import { ReviewError } from './proposalReview'
import { newsSignal } from './researcherNews'
import { allowedSources } from './sourcePolicy'

// Parse only the lookup keys here. Compare the entire record with its canonical form below.
const reference = z.object({
  sources: z.tuple([z.number().int().positive()]),
  evidence: z.object({
    centerId: z.number().int().positive(),
    sources: z.tuple([z.object({ checkedAt: z.string(), snapshotHash: z.string() })]),
    reviewHistory: z.array(z.unknown()).optional(),
  }),
  diff: z.object({ eventDate: z.object({ to: z.string() }) }),
})

/** Recheck the citation and subject under the same locks on approve and apply. */
export async function validateNews(req: PayloadRequest, doc: AgentProposal) {
  const parsed = reference.safeParse(doc)
  if (!parsed.success || doc.targetCollection !== 'content' || doc.targetId != null)
    throw new ReviewError('invalid_news_entry', 422)
  const {
    centerId,
    sources: [citation],
    reviewHistory,
  } = parsed.data.evidence
  const [sourceId] = parsed.data.sources
  const transactionID = await req.transactionID
  if (!transactionID) throw new ReviewError('transactions_required', 503)
  const db = req.payload.db.sessions?.[transactionID]?.db as
    Pick<PostgresAdapter['drizzle'], 'execute'> | undefined
  if (!db) throw new ReviewError('transactions_required', 503)
  // The parent lock also blocks creation of another draft through its version FK.
  await db.execute(sql`SELECT id FROM rescue_centers WHERE id = ${centerId} FOR UPDATE`)
  await db.execute(sql`SELECT id FROM sources WHERE id = ${sourceId} FOR SHARE`)
  const common = { req, depth: 0, overrideAccess: false as const }
  const centre = await req.payload.findByID({
    ...common,
    collection: 'rescue-centers',
    id: centerId,
    draft: true,
    select: { name: true, slug: true, country: true, website: true },
  })
  const record = await req.payload.findByID({
    ...common,
    collection: 'sources',
    id: sourceId,
    select: { type: true, url: true, trustLevel: true },
  })
  try {
    const [source] = allowedSources([record])
    if (!source) throw new Error('untrusted')
    const signal = newsSignal(
      {
        schemaVersion: 1,
        proposalType: doc.proposalType,
        locale: 'en',
        targetId: String(centerId),
        sourceId,
        quote: doc.summary,
        eventDate: parsed.data.diff.eventDate.to,
        snapshotHash: citation.snapshotHash,
        confidence: doc.confidence,
      },
      centre,
      source,
      citation.checkedAt,
      new Date(),
    )
    const evidence = { ...signal.evidence, ...(reviewHistory ? { reviewHistory } : {}) }
    if (
      doc.confidence !== signal.confidence ||
      !isDeepStrictEqual(doc.diff, signal.diff) ||
      !isDeepStrictEqual(doc.evidence, evidence)
    )
      throw new Error('mismatch')
    if (doc.status === 'approved') {
      // Only the review service can add a protected approval to this history.
      z.object({
        action: z.literal('approve'),
        signalHash: z.literal(signal.evidence.signalHash),
      }).parse(reviewHistory?.at(-1))
    }
    return { centre, sourceId, date: signal.diff.eventDate.to, checkedAt: citation.checkedAt }
  } catch {
    throw new ReviewError('invalid_news_entry', 422)
  }
}

export async function createNewsDraft(req: PayloadRequest, doc: AgentProposal) {
  const { centre, sourceId, date, checkedAt } = await validateNews(req, doc)
  const draft = await req.payload.create({
    req: { transactionID: req.transactionID, user: req.user, context: req.context },
    overrideAccess: false,
    depth: 0,
    draft: true,
    collection: 'content',
    locale: 'en',
    data: {
      type: 'news',
      slug: `rescue-news-${date}-${doc.id}`,
      title: `${centre.name} · ${date}`,
      excerpt: doc.summary,
      body: rich([doc.summary]),
      sources: [sourceId],
      crossLink: { rescueCenter: centre.id },
      aiGenerated: true,
      provenance: {
        aiAssisted: true,
        aiChecked: true,
        aiTranslated: false,
        lastAgentCheckedAt: checkedAt,
        humanReviewed: false,
        sourceVerified: false,
      },
      _status: 'draft',
    },
  })
  return draft.id
}

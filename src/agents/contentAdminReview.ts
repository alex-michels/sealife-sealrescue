import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import type { PayloadRequest } from 'payload'
import { z } from 'zod'
import type { AgentProposal } from '../payload-types'
import { rich } from '../content/rich'
import { CONTENT_ADMIN_SUCCESS } from '../hooks/contentAdminRun'
import { CONTENT_ADMIN_QUEUE } from '../hooks/proposalLifecycle'
import { assertNewsStub } from './contentAdmin'
import { editorialCopy } from './editorialCopy'
import { validateNews } from './newsReview'
import { ReviewError } from './proposalReview'
import { checkLead } from './researcherNews'

const id = z.int().positive()
const stamp = z.iso.datetime()
const proof = z.object({
  checkedAt: stamp,
  snapshotHash: z.string().regex(/^[a-f0-9]{64}$/),
  expectedUpdatedAt: stamp,
})
export const contentAdminRequest = proof.extend({ runId: id }).strict()
const parentEvidence = z
  .object({
    kind: z.literal('researcher-news'),
    appliedTargetId: id,
    sources: z.tuple([
      z.object({
        sourceId: id,
        trustLevel: z.number(),
        url: z.string().url(),
        checkedAt: stamp,
        snapshotHash: z.string(),
        type: z.enum(['official', 'news']),
      }),
    ]),
    reviewHistory: z.array(z.object({ action: z.string() }).passthrough()).min(2),
  })
  .passthrough()
const changed = (): never => {
  throw new ReviewError('target_changed')
}
const invalid = (): never => {
  throw new ReviewError('invalid_editorial_news', 422)
}

async function transaction(req: PayloadRequest) {
  const tx = await req.transactionID
  const db =
    tx &&
    (req.payload.db.sessions?.[tx]?.db as Pick<PostgresAdapter['drizzle'], 'execute'> | undefined)
  if (!db) throw new ReviewError('transactions_required', 503)
  return db
}

const read = (req: PayloadRequest) => ({
  req: { transactionID: req.transactionID, user: req.user, context: req.context },
  overrideAccess: false as const,
  depth: 0,
  locale: 'en' as const,
  fallbackLocale: false as const,
})

/** All publishable wording comes from the immutable, reviewed finding. The worker only supplies
 * its new check time, fingerprint and expected target revision. */
async function prepare(req: PayloadRequest, parentId: number, input: z.infer<typeof proof>) {
  const db = await transaction(req)
  await db.execute(sql`SELECT id FROM agent_proposals WHERE id=${parentId} FOR UPDATE`)
  const parent = await req.payload.findByID({
    ...read(req),
    collection: 'agent-proposals',
    id: parentId,
  })
  const parsed = parentEvidence.safeParse(parent.evidence)
  if (parent.status !== 'applied' || parent.proposalType !== 'news_draft' || !parsed.success)
    return invalid()
  const { appliedTargetId, reviewHistory, ...metadata } = parsed.data
  const [citation] = metadata.sources
  const now = Date.now()
  if (
    parent.targetId !== String(appliedTargetId) ||
    reviewHistory.at(-1)?.action !== 'apply' ||
    input.snapshotHash !== citation.snapshotHash ||
    Date.parse(input.checkedAt) < Date.parse(citation.checkedAt) ||
    Date.parse(input.checkedAt) > now ||
    now - Date.parse(input.checkedAt) > 86400000
  )
    return changed()
  // Reconstruct the approved parent without the subsequent apply event. This uses exactly
  // the Researcher checks for date, original TTL, quote, source trust, approval and center.
  const approved = {
    ...parent,
    targetId: null,
    status: 'approved' as const,
    evidence: {
      ...metadata,
      reviewHistory: reviewHistory.slice(0, -1),
    } as AgentProposal['evidence'],
  }
  const { centre, sourceId, date } = await validateNews(req, approved)
  await db.execute(sql`SELECT id FROM content WHERE id=${appliedTargetId} FOR UPDATE`)
  // Only the original Researcher version is eligible, even if an editor reverted a later edit.
  const versions = await req.payload.findVersions({
    ...read(req),
    collection: 'content',
    where: { parent: { equals: appliedTargetId } },
    limit: 1,
  })
  if (versions.totalDocs !== 1) return changed()
  const draft = await req.payload.findByID({
    ...read(req),
    collection: 'content',
    id: appliedTargetId,
    draft: true,
  })
  if (draft.updatedAt !== input.expectedUpdatedAt) return changed()
  try {
    assertNewsStub(draft, {
      id: appliedTargetId,
      parentId,
      eventDate: date,
      name: centre.name,
      quote: parent.summary,
      sourceId,
      centerId: centre.id,
    })
  } catch {
    return changed()
  }
  const action = checkLead(parent.summary, date, centre.name)
  const copy = editorialCopy({
    name: centre.name,
    action,
    eventDate: date,
    sourceUrl: citation.url,
    official: citation.type === 'official',
    slug: draft.slug,
  })
  const diff = {
    title: { from: draft.title, to: copy.title },
    excerpt: { from: draft.excerpt, to: copy.excerpt },
    body: { from: parent.summary, to: copy.paragraphs.join('\n') },
    related: { from: null, to: copy.related.url },
    vk: { from: null, to: copy.vk },
    telegram: { from: null, to: copy.telegram },
  }
  const signalHash = createHash('sha256')
    .update(
      JSON.stringify([
        parentId,
        metadata.signalHash,
        appliedTargetId,
        input.expectedUpdatedAt,
        input.checkedAt,
        input.snapshotHash,
        diff,
      ]),
    )
    .digest('hex')
  const proposal = {
    proposalType: 'news_draft' as const,
    targetCollection: 'content',
    targetId: String(appliedTargetId),
    summary: copy.title,
    sources: [sourceId],
    confidence: parent.confidence,
    diff,
    evidence: {
      kind: 'content-admin-v1',
      parentId,
      centerId: centre.id,
      signalHash,
      expectedUpdatedAt: input.expectedUpdatedAt,
      checkedAt: input.checkedAt,
      snapshotHash: input.snapshotHash,
      sources: [{ sourceId, url: citation.url, checkedAt: input.checkedAt }],
      claims: [{ sourceId, field: 'body', quote: parent.summary }],
    },
  }
  return { proposal, copy, appliedTargetId, url: citation.url }
}

export async function queueContentAdmin(
  req: PayloadRequest,
  parentId: number,
  body: z.infer<typeof contentAdminRequest>,
) {
  if (
    req.user?.role !== 'agent' ||
    (process.env.CONTENT_ADMIN_USER_ID && String(req.user.id) !== process.env.CONTENT_ADMIN_USER_ID)
  )
    throw new ReviewError('agent_required', 403)
  if (req.transactionID) return invalid()
  const tx = await req.payload.db.beginTransaction()
  if (!tx) throw new ReviewError('transactions_required', 503)
  const previous = req.locale
  req.transactionID = tx
  req.locale = 'en'
  try {
    const db = await transaction(req)
    await db.execute(sql`SELECT id FROM agent_runs WHERE id=${body.runId} FOR UPDATE`)
    const run = await req.payload.findByID({
      ...read(req),
      collection: 'agent-runs',
      id: body.runId,
    })
    if (
      run.agentName !== 'content_admin' ||
      !run.logs ||
      typeof run.logs !== 'object' ||
      Array.isArray(run.logs) ||
      run.logs.ownerId !== req.user.id ||
      run.logs.parentId !== parentId
    )
      return invalid()
    if (run.status === 'success') {
      await req.payload.db.commitTransaction(tx)
      return { proposalId: null }
    }
    if (run.status !== 'running') return invalid()
    const { proposal } = await prepare(req, parentId, body)
    const duplicate = await req.payload.find({
      ...read(req),
      collection: 'agent-proposals',
      limit: 1,
      where: {
        and: [
          { proposalType: { equals: 'news_draft' } },
          { targetCollection: { equals: 'content' } },
          { targetId: { equals: proposal.targetId } },
          { status: { in: ['pending', 'approved'] } },
        ],
      },
    })
    let proposalId: number | null = null
    if (!duplicate.totalDocs) {
      const saved = await req.payload.create({
        ...read(req),
        collection: 'agent-proposals',
        context: { ...req.context, [CONTENT_ADMIN_QUEUE]: true },
        data: { ...proposal, status: 'pending', agentRun: body.runId },
      })
      proposalId = saved.id
    }
    await req.payload.update({
      ...read(req),
      collection: 'agent-runs',
      id: body.runId,
      context: { ...req.context, [CONTENT_ADMIN_SUCCESS]: true },
      data: { status: 'success', logs: { ownerId: req.user.id, parentId, proposalId } },
    })
    await req.payload.db.commitTransaction(tx)
    return { proposalId }
  } catch (error) {
    await req.payload.db.rollbackTransaction(tx)
    throw error
  } finally {
    delete req.transactionID
    req.locale = previous
  }
}

function link(label: string, url: string) {
  const paragraph = rich([label]).root.children[0]
  return {
    ...paragraph,
    children: [
      {
        type: 'link',
        version: 3,
        format: '',
        indent: 0,
        direction: 'ltr',
        fields: { linkType: 'custom', url, newTab: false },
        children: paragraph.children,
      },
    ],
  }
}

export async function reviewContentAdmin(req: PayloadRequest, doc: AgentProposal, apply: boolean) {
  const parsed = proof
    .extend({ parentId: id, reviewHistory: z.array(z.json()).optional() })
    .safeParse(doc.evidence)
  if (!parsed.success) return invalid()
  const { parentId, reviewHistory } = parsed.data
  const { proposal, copy, appliedTargetId, url } = await prepare(req, parentId, parsed.data)
  if (
    doc.targetCollection !== 'content' ||
    doc.targetId !== proposal.targetId ||
    doc.summary !== proposal.summary ||
    doc.confidence !== proposal.confidence ||
    !isDeepStrictEqual(doc.diff, proposal.diff) ||
    !isDeepStrictEqual(doc.sources, proposal.sources) ||
    !isDeepStrictEqual(doc.evidence, {
      ...proposal.evidence,
      ...(reviewHistory && { reviewHistory }),
    })
  )
    return invalid()
  if (apply) {
    const approval = z.object({
      action: z.literal('approve'),
      signalHash: z.literal(proposal.evidence.signalHash),
    })
    if (doc.status !== 'approved' || !approval.safeParse(reviewHistory?.at(-1)).success)
      return invalid()
    const { root } = rich(copy.paragraphs)
    const updated = await req.payload.update({
      ...read(req),
      collection: 'content',
      id: appliedTargetId,
      draft: true,
      data: {
        title: copy.title,
        excerpt: copy.excerpt,
        body: {
          root: {
            ...root,
            children: [
              ...root.children,
              link('Read the original report', url),
              link(copy.related.label, copy.related.url),
            ],
          },
        },
        topics: ['rescue'],
        _status: 'draft',
        provenance: {
          aiAssisted: true,
          aiChecked: true,
          aiTranslated: false,
          humanReviewed: false,
          reviewedAt: null,
          reviewedBy: null,
          sourceVerified: false,
          lastHumanVerifiedAt: null,
          lastAgentCheckedAt: parsed.data.checkedAt,
        },
      },
    })
    if (updated._status !== 'draft') return changed()
  }
  return appliedTargetId
}

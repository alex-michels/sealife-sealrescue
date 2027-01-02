import { z } from 'zod'
import { allowedSources } from './sourcePolicy'
import { verifyResearcherFacts } from './researcherVerification'
import { isPack } from './editorialPack'
import { createPackDraft, validatePack } from './editorialReview'
import { reviewContentAdmin } from './contentAdminReview'
import { createNewsDraft, validateNews } from './newsReview'
import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import type { PayloadRequest, RequiredDataFromCollectionSlug } from 'payload'
import { APPLY_PROPOSAL, REVIEW_PROPOSAL } from '@/hooks/proposalLifecycle'
import {
  centerDraftData,
  editProposal,
  ReviewError,
  reviewRequestSchema,
  storedResearcherProposal,
} from './proposalReview'
import { reviewTranslation } from './translationReview'

/** All reads and writes share the same transaction; row locks serialize concurrent applications. */
export async function reviewProposal(req: PayloadRequest, id: number, input: unknown) {
  if (!req.user || !['admin', 'editor'].includes(req.user.role))
    throw new ReviewError('editor_required', 403)
  const parsed = reviewRequestSchema.safeParse(input)
  if (!parsed.success) throw new ReviewError('invalid_request', 400)
  const action = parsed.data
  const payload = req.payload
  if (req.transactionID) throw new ReviewError('nested_review_transaction', 409)
  const transactionID = await payload.db.beginTransaction()
  if (!transactionID) throw new ReviewError('transactions_required', 503)
  req.transactionID = transactionID
  const previousLocale = req.locale
  req.locale = 'en'
  try {
    const db = payload.db.sessions?.[transactionID]?.db as
      Pick<PostgresAdapter['drizzle'], 'execute'> | undefined
    if (!db) throw new ReviewError('transactions_required', 503)
    await db.execute(sql`SELECT id FROM agent_proposals WHERE id = ${id} FOR UPDATE`)
    const doc = await payload.findByID({
      collection: 'agent-proposals',
      id,
      req,
      overrideAccess: false,
      depth: 0,
    })
    const evidence =
      doc.evidence && typeof doc.evidence === 'object' && !Array.isArray(doc.evidence)
        ? doc.evidence
        : {}
    if (doc.status === 'applied' && action.action === 'apply') {
      await payload.db.commitTransaction(transactionID)
      return { status: 'applied', targetId: evidence.appliedTargetId ?? doc.targetId }
    }
    if (doc.updatedAt !== action.expectedUpdatedAt) throw new ReviewError('proposal_changed')
    if (doc.status === 'applied') throw new ReviewError('already_applied')
    if (doc.proposalType === 'stale_translation') {
      const result = await reviewTranslation(req, doc, action)
      await payload.db.commitTransaction(transactionID)
      return result
    }
    const history = Array.isArray(evidence.reviewHistory) ? evidence.reviewHistory : []
    if (history.length >= 100) throw new ReviewError('review_history_limit')
    const reviewedEvidence = {
      ...evidence,
      reviewHistory: [
        ...history,
        {
          action: action.action,
          actorId: req.user.id,
          at: new Date().toISOString(),
          notes: action.notes,
          // Preserve the reviewed revision's diff even if a later edit supersedes it.
          diff: doc.diff ?? null,
          ...(doc.proposalType === 'news_draft' && action.action === 'approve'
            ? { signalHash: evidence.signalHash }
            : {}),
        },
      ],
    }
    const common = { req, overrideAccess: false as const, depth: 0 }
    // A reviewer can return after the center or source has changed. Check live
    // evidence against the current draft and the locked source rows on both actions.
    const editorial = doc.proposalType === 'news_draft' && evidence.kind === 'content-admin-v1'
    const liveCenter = evidence.kind === 'researcher-center'
    const checkedCenter = async () => {
      const proposal = storedResearcherProposal(doc)
      let target = null
      if (proposal.targetId !== null) {
        const targetId = Number(proposal.targetId)
        if (!Number.isSafeInteger(targetId) || targetId <= 0)
          throw new ReviewError('invalid_target', 422)
        await db.execute(sql`SELECT id FROM rescue_centers WHERE id = ${targetId} FOR UPDATE`)
        target = await payload.findByID({
          ...common,
          collection: 'rescue-centers',
          id: targetId,
          draft: true,
        })
      }
      if (liveCenter) {
        const ids = proposal.sources.map((s) => s.sourceId).sort((a, b) => a - b)
        if (ids.length > 3) throw new ReviewError('invalid_source_count', 422)
        const snapshots = z
          .array(
            z.object({
              sourceId: z.number(),
              url: z.string(),
              checkedAt: z.string(),
              text: z.string(),
            }),
          )
          .parse(evidence.snapshots)
        for (const sourceId of ids)
          await db.execute(sql`SELECT id FROM sources WHERE id = ${sourceId} FOR SHARE`)
        const { docs } = await payload.find({
          ...common,
          collection: 'sources',
          where: { id: { in: ids } },
          pagination: false,
          select: { url: true, type: true, trustLevel: true },
        })
        const verified = verifyResearcherFacts(proposal, {
          target: target ? { ...target } : null,
          sources: allowedSources(docs),
          snapshots,
        })
        if (!verified || verified.confidence !== proposal.confidence)
          throw new ReviewError('target_changed')
      }
      return { proposal, target }
    }
    if (action.action !== 'apply') {
      if (doc.proposalType === 'news_draft' && action.action === 'edit')
        throw new ReviewError('news_edit_unsupported', 422)
      if (action.action === 'approve' || action.action === 'reject') {
        // A news citation can expire or a release manifest can change after approval.
        // An editor must still be able to retire the old proposal without applying it.
        const rejectApprovedDraft =
          action.action === 'reject' &&
          (doc.proposalType === 'news_draft' || isPack(doc)) &&
          doc.status === 'approved'
        if (doc.status !== 'pending' && !rejectApprovedDraft)
          throw new ReviewError('pending_proposal_required')
        if (action.action === 'approve') {
          if (isPack(doc)) await validatePack(req, doc)
          else if (editorial) await reviewContentAdmin(req, doc, false)
          else if (doc.proposalType === 'news_draft') await validateNews(req, doc)
          else if (liveCenter) await checkedCenter()
          else storedResearcherProposal(doc)
        }
      }
      const result = await payload.update({
        ...common,
        collection: 'agent-proposals',
        id,
        context: { ...req.context, [REVIEW_PROPOSAL]: true },
        data: {
          status:
            action.action === 'approve'
              ? 'approved'
              : action.action === 'reject'
                ? 'rejected'
                : 'pending',
          ...(action.action === 'edit' ? { diff: editProposal(doc, action.values) } : {}),
          reviewerNotes: action.notes,
          evidence: reviewedEvidence,
        },
      })
      await payload.db.commitTransaction(transactionID)
      return { status: result.status, targetId: result.targetId }
    }
    if (doc.status !== 'approved') throw new ReviewError('approved_proposal_required')
    let draftId: number
    if (isPack(doc)) {
      draftId = await createPackDraft(req, doc)
    } else if (editorial) {
      draftId = await reviewContentAdmin(req, doc, true)
    } else if (doc.proposalType === 'news_draft') {
      draftId = await createNewsDraft(req, doc)
    } else {
      const { proposal, target } = await checkedCenter()
      const data = centerDraftData(proposal, target)
      const draft = target
        ? await payload.update({
            ...common,
            collection: 'rescue-centers',
            id: target.id,
            draft: true,
            data,
          })
        : await payload.create({
            ...common,
            collection: 'rescue-centers',
            draft: true,
            data: data as RequiredDataFromCollectionSlug<'rescue-centers'>,
          })
      draftId = draft.id
    }
    await payload.update({
      ...common,
      collection: 'agent-proposals',
      id,
      context: { ...req.context, [APPLY_PROPOSAL]: true },
      data: {
        status: 'applied',
        targetId: String(draftId),
        reviewerNotes: action.notes,
        evidence: { ...reviewedEvidence, appliedTargetId: draftId },
      },
    })
    await payload.db.commitTransaction(transactionID)
    return { status: 'applied', targetId: draftId }
  } catch (error) {
    await payload.db.rollbackTransaction(transactionID)
    if (error instanceof ReviewError) throw error
    throw new ReviewError('review_failed', 409)
  } finally {
    delete req.transactionID
    req.locale = previousLocale
  }
}

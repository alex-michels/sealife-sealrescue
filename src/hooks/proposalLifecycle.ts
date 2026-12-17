import { APIError, type CollectionBeforeChangeHook } from 'payload'

// Symbols cannot be supplied through REST/GraphQL request JSON.
export const APPLY_PROPOSAL = Symbol('apply-proposal')
export const REVIEW_PROPOSAL = Symbol('review-proposal')

export const guardProposalLifecycle: CollectionBeforeChangeHook = ({
  data,
  originalDoc,
  req,
  context,
}) => {
  const internal = context as Record<symbol, unknown>
  if (originalDoc?.status === 'applied') throw new APIError('Applied proposals are immutable.', 409)
  if (data.status === 'applied' && internal[APPLY_PROPOSAL] !== true) {
    throw new APIError('Use the review queue to apply a proposal.', 403)
  }
  if (
    originalDoc?.status === 'approved' &&
    internal[APPLY_PROPOSAL] !== true &&
    internal[REVIEW_PROPOSAL] !== true
  ) {
    // An ordinary CMS edit invalidates approval even when its payload repeats status=approved.
    data.status = 'pending'
  }
  // Only the locked review service can write the decision history and applied target.
  if (internal[REVIEW_PROPOSAL] !== true && internal[APPLY_PROPOSAL] !== true) {
    const prior = originalDoc?.evidence
    if (data.evidence !== undefined || !originalDoc) {
      const evidence =
        data.evidence && typeof data.evidence === 'object' && !Array.isArray(data.evidence)
          ? { ...data.evidence }
          : {}
      delete evidence.appliedTargetId
      delete evidence.reviewHistory
      if (Array.isArray(prior?.reviewHistory)) evidence.reviewHistory = prior.reviewHistory
      if (Object.keys(evidence).length || data.evidence !== undefined) data.evidence = evidence
    }
  }
  if (req.user?.role === 'agent') {
    data.status = 'pending'
    data.reviewerNotes = null
  }
  return data
}

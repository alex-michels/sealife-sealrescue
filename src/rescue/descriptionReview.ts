import type { CollectionBeforeChangeHook } from 'payload'
import type { RescueCenter } from '../payload-types'
import { isDeepStrictEqual } from 'node:util'

// The provenance fields refer only to this locale's description. A verification
// of one contact field, the whole center or a different locale is independent.
export const bindDescriptionReview: CollectionBeforeChangeHook<RescueCenter> = ({
  data,
  originalDoc,
  req,
}) => {
  const previous = originalDoc?.provenance
  if (data.description === undefined && data.provenance === undefined) return data
  const text = data.description === undefined ? originalDoc?.description : data.description
  const changed = !isDeepStrictEqual(text, originalDoc?.description)
  const p = { ...previous, ...data.provenance }
  const explicit = data.provenance?.humanReviewed === true && !previous?.humanReviewed
  const editor = req.user?.role === 'admin' || req.user?.role === 'editor'
  const review = Boolean(text?.root?.children?.length && editor && explicit)
  const retained = !changed && !!previous?.humanReviewed && p.humanReviewed === true
  if (!text?.root?.children?.length) {
    p.aiAssisted = false
    p.aiTranslated = false
    p.aiChecked = false
  } else if (changed && previous?.aiChecked) {
    p.aiChecked = false
  }
  p.humanReviewed = review || retained
  p.reviewedBy = review ? req.user?.id : retained ? previous?.reviewedBy : null
  p.reviewedAt = review ? new Date().toISOString() : retained ? previous?.reviewedAt : null
  return { ...data, provenance: p }
}

import type { CollectionBeforeOperationHook } from 'payload'

/**
 * Payload chooses the destination (version vs. live row) before beforeChange.
 * Contributors always write versions, even on a publish-shaped or bulk request.
 * Changing _status later alone can remove the published row from public reads.
 */
export const contributorDraft: CollectionBeforeOperationHook = ({ args, operation, req }) => {
  if (operation !== 'create' && operation !== 'update') return
  if (req.user?.role !== 'agent' && req.user?.role !== 'translator') return
  return {
    ...args,
    data: { ...args.data, _status: 'draft' },
    draft: true,
    publishAllLocales: false,
    unpublishAllLocales: false,
    publishSpecificLocale: undefined,
  }
}

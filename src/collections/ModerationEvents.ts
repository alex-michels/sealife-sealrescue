import type { CollectionConfig } from 'payload'
import { isEditor } from '../access/roles'

const states = ['pending', 'approved', 'rejected']

/** Internal audit trail. Numeric IDs deliberately have no relationship or cascading delete. */
export const ModerationEvents: CollectionConfig = {
  slug: 'moderation-events',
  lockDocuments: false,
  admin: {
    useAsTitle: 'action',
    defaultColumns: [
      'createdAt',
      'submissionId',
      'action',
      'previousStatus',
      'nextStatus',
      'actorId',
    ],
    hidden: true,
  },
  access: { read: isEditor, create: () => false, update: () => false, delete: () => false },
  fields: [
    { name: 'submissionId', type: 'number', required: true, min: 1, index: true },
    { name: 'actorId', type: 'number', min: 1 },
    {
      name: 'action',
      type: 'select',
      required: true,
      options: ['submitted', 'approved', 'rejected', 'reopened', 'edited', 'deleted'],
    },
    { name: 'previousStatus', type: 'select', options: states },
    { name: 'nextStatus', type: 'select', options: states },
  ],
}

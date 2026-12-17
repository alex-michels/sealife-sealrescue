import type { CollectionConfig } from 'payload'

// No public records or admin UI. The dedicated server operation only uses a signed cookie.
export const DailyStreaks: CollectionConfig = {
  slug: 'daily-streaks',
  admin: { hidden: true },
  lockDocuments: false,
  access: {
    read: () => false,
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  fields: [
    { name: 'visitor', type: 'text', required: true, unique: true },
    { name: 'lastDay', type: 'number', required: true, index: true },
    { name: 'days', type: 'number', required: true, min: 1 },
  ],
}

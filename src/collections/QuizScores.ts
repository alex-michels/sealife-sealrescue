import type { CollectionConfig } from 'payload'

// Server-only ledgers. Even staff use the public projection, never a raw player key.
const privateLedger = {
  lockDocuments: false,
  admin: { hidden: true },
  access: { read: () => false, create: () => false, update: () => false, delete: () => false },
} satisfies Partial<CollectionConfig>

export const QuizScores: CollectionConfig = {
  ...privateLedger,
  slug: 'quiz-scores',
  indexes: [{ fields: ['board', 'playerKey'], unique: true }],
  fields: [
    { name: 'board', type: 'text', required: true },
    { name: 'quizId', type: 'number', required: true, min: 1 },
    { name: 'playerKey', type: 'text', required: true },
    { name: 'score', type: 'number', required: true, min: 0 },
    { name: 'expiresAt', type: 'date', index: true, required: true },
  ],
}

export const QuizRounds: CollectionConfig = {
  ...privateLedger,
  slug: 'quiz-rounds',
  fields: [
    { name: 'nonce', type: 'text', unique: true, required: true },
    { name: 'expiresAt', type: 'date', index: true, required: true },
  ],
}

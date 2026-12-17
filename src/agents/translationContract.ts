import { z } from 'zod'
import { sourceSchema } from './sourcePolicy'

const hash = z.string().regex(/^[a-f0-9]{64}$/)
const id = z.int().positive()
const segmentID = z.string().min(1).max(200)
const text = z
  .string()
  .max(8000)
  .refine((value) => value.trim().length > 0)
const option = z.strictObject({
  russian: z.string(),
  variants: z.array(z.string()),
  note: z.string(),
  locked: z.boolean(),
})
export const translationInput = z
  .strictObject({
    revision: hash,
    segments: z
      .array(
        z.strictObject({
          id: segmentID,
          text,
          hints: z.array(z.strictObject({ english: z.string(), options: z.array(option) })),
        }),
      )
      .min(1)
      .max(200),
    sources: z.array(sourceSchema).min(1).max(3),
  })
  .nullable()

export const submission = z.strictObject({
  revision: hash,
  segments: z
    .array(
      z.strictObject({
        id: segmentID,
        text,
        sourceId: id,
        quote: z
          .string()
          .min(12)
          .max(400)
          .refine((s) => s.trim().length >= 12),
      }),
    )
    .min(1)
    .max(200),
  snapshots: z
    .array(
      z.strictObject({
        sourceId: id,
        url: z.string().url().max(2048),
        checkedAt: z.iso.datetime(),
        text: z.string().min(12).max(10000),
      }),
    )
    .min(1)
    .max(3),
})
export type Submission = z.infer<typeof submission>
export const enqueueRequest = z.strictObject({ runId: id, candidate: submission })
export const enqueueResult = z.strictObject({ proposalId: id.nullable() })

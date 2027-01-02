import { z } from 'zod'
import { topicSlugs } from '../content/topics'

// Shared with the read-only editor preview. Hashing and all write decisions stay on the server.
export const text = z.string().trim().min(1).max(5000)
export const bilingual = z.strictObject({ en: text, ru: text })
export const slug = z
  .string()
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
export const url = z
  .url({ protocol: /^https$/ })
  .max(2048)
  .refine((value) => {
    const parsed = new URL(value)
    return !parsed.username && !parsed.password && !parsed.port
  })
export const checkedAt = z.iso.date().refine((day) => day <= new Date().toISOString().slice(0, 10))
export const article = z
  .strictObject({
    slug,
    topics: z.array(z.enum(topicSlugs)).min(1),
    title: bilingual,
    summary: bilingual,
    paragraphs: z
      .array(bilingual.extend({ sourceIds: z.array(text).min(1) }))
      .min(1)
      .max(40),
    sources: z
      .array(
        z.strictObject({
          id: text,
          title: text,
          url,
          checkedAt,
          confidence: z.number().min(0).max(1),
        }),
      )
      .min(1),
  })
  .refine((record) => {
    const ids = new Set(record.sources.map((source) => source.id))
    const citations = new Set(record.paragraphs.flatMap((p) => p.sourceIds))
    return (
      ids.size === record.sources.length &&
      record.paragraphs.every((p) => new Set(p.sourceIds).size === p.sourceIds.length) &&
      ids.size === citations.size &&
      [...citations].every((id) => ids.has(id))
    )
  }, 'Citations must match the source list exactly')

export type EditorialArticle = z.infer<typeof article>

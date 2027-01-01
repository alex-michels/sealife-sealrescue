import { z } from 'zod'
import { sectionRoutes } from './sections'
import { topicSlugs } from '../content/topics'

const plain = z
  .string()
  .trim()
  .min(1)
  .max(400)
  .regex(/^[^<>\p{Cc}]+$/u)
const pair = z.strictObject({ ru: plain, en: plain })
const slug = z
  .string()
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
  .max(64)
const domain = z
  .string()
  .max(253)
  .regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/)
const site = z.strictObject({ domain, brand: pair, tagline: pair })
const links = z.strictObject({
  crossLife: plain,
  crossLifeCta: plain,
  crossRescue: plain,
  crossRescueCta: plain,
  crossRescueCurious: plain,
  crossRescueCuriousCta: plain,
})
const unique = (values: string[]) => new Set(values).size === values.length
const section = z.strictObject({ label: pair, title: pair, intro: pair })
const sectionSlugs = sectionRoutes.map((route) => route.slug)

/** Validate the public build profile in CI and before changing projects. No runtime loading. */
export const nicheSchema = z
  .strictObject({
    id: slug,
    topic: pair,
    language_base: z.literal('en'),
    entities: z.array(slug).min(1).max(64).refine(unique),
    content_types: z
      .array(z.enum(['article', 'news', 'meme', 'page']))
      .min(1)
      .refine(unique),
    sources: z.strictObject({
      collection: z.literal('sources'),
      minTrust: z.number().min(0.8).max(1),
    }),
    glossary: z.enum(['pinnipeds', 'empty']),
    games: z.array(slug).max(64).refine(unique),
    monetization: z.array(z.enum(['donations', 'products', 'merch'])).refine(unique),
    rescuePreviewLabel: slug,
    sites: z.strictObject({ sealife: site, sealrescue: site }),
    crossLinks: z.strictObject({ ru: links, en: links }),
    sections: z.record(z.enum(sectionSlugs), section),
    taxonomy: z.record(z.enum(topicSlugs), pair),
  })
  .superRefine((n, ctx) => {
    const a = n.sites.sealife.domain,
      b = n.sites.sealrescue.domain
    if (a === b || a.endsWith('.' + b) || b.endsWith('.' + a))
      ctx.addIssue({ code: 'custom', path: ['sites'], message: 'Separate public domains required' })
    if (
      n.id !== 'pinnipeds' &&
      (n.glossary === 'pinnipeds' ||
        n.games.length > 0 ||
        [a, b].some((host) => /(^|\.)(sealife|sealrescue)\.info$/.test(host)))
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['id'],
        message:
          'A clone needs its own domains and an empty catalog until its local data adapters are reviewed',
      })
    }
  })

export type Niche = z.infer<typeof nicheSchema>

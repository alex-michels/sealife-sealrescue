import { describe, it, expect } from 'vitest'
import { nicheSchema } from '@/site/nicheSchema'
import { niche, seedPlan, siteForHost } from '@/site/niche'
import { sites, siteBaseUrl } from '@/site/config'
import { sectionDefs } from '@/site/sections'
import { defaultLocale } from '@/i18n/config'
import { topicLabel } from '@/content/topics'
import { gamesSeed } from '@/seed/m1SeedData'
import { MIN_SOURCE_TRUST } from '@/agents/sourcePolicy'

describe('M4-T08 · a build-time subject profile', () => {
  it('binds brand, both locales, the editorial floor and the reviewed game catalog', () => {
    expect(nicheSchema.parse(niche)).toEqual(niche)
    expect(niche.language_base).toBe(defaultLocale)
    expect(siteBaseUrl(sites.sealrescue)).toBe('https://sealrescue.info')
    expect(sites.sealife.brand).toEqual({ ru: 'Тюлень.Инфо', en: 'SeaLife.Info' })
    expect(sites.sealrescue.brand).toEqual({ ru: 'Спасение тюленей', en: 'Seal Rescue' })
    expect(sectionDefs.map((section) => section.slug).sort()).toEqual(
      Object.keys(niche.sections).sort(),
    )
    expect(topicLabel('rescue', 'ru')).toBe('Спасение')
    expect(MIN_SOURCE_TRUST).toBeGreaterThanOrEqual(0.8)
    const plan = seedPlan(niche)
    expect(plan.examples && plan.glossary).toBe(true)
    for (const slug of plan.games) expect(gamesSeed.some((item) => item.slug === slug)).toBe(true)
    expect(niche.monetization).toEqual([])
  })
  it('supports independent domains and previews without copying data from this topic', () => {
    const candidate = structuredClone(niche)
    candidate.id = 'birds'
    expect(nicheSchema.safeParse(candidate).success).toBe(false)
    candidate.sites.sealife.domain = 'field.example'
    candidate.sites.sealrescue.domain = 'rehab.example'
    candidate.rescuePreviewLabel = 'bird-help'
    candidate.topic = { ru: 'Птицы', en: 'Birds' }
    candidate.glossary = 'empty'
    candidate.games = []
    const clone = nicheSchema.parse(candidate)
    expect(siteForHost(clone, 'WWW.Rehab.Example:443')).toBe('sealrescue')
    expect(siteForHost(clone, 'staging.bird-help.test')).toBe('sealrescue')
    expect(siteForHost(clone, 'notbird-help.test')).toBe('sealife')
    expect(siteForHost(clone, 'bird-help.field.example')).toBe('sealife')
    expect(siteForHost(clone, 'sealrescue.info')).toBe('sealife')
    expect(seedPlan(clone)).toEqual({ examples: false, glossary: false, games: new Set() })
  })
  it('refuses missing text, extra locale or routes, weak sources, duplicate games and overlapping domains', () => {
    for (const patch of [
      { language_base: 'ru' },
      { language_base: 'de' },
      { sources: { collection: 'sources', minTrust: 0.5 } },
      { games: ['seal-run', 'seal-run'] },
      { topic: { en: ' ', ru: 'Тюлени' } },
      { topic: { ...niche.topic, de: 'Robben' } },
      { sections: { ...niche.sections, forged: niche.sections.games } },
      { sections: { games: niche.sections.games } },
      { taxonomy: {} },
      {
        sites: {
          ...niche.sites,
          sealife: { ...niche.sites.sealife, domain: 'https://example.test/redirect' },
        },
      },
      {
        sites: {
          ...niche.sites,
          sealife: { ...niche.sites.sealife, domain: 'shop.sealrescue.info' },
        },
      },
      { publish: true },
      { monetization: ['https://example.test'] },
    ])
      expect(nicheSchema.safeParse({ ...niche, ...patch }).success).toBe(false)
  })
})

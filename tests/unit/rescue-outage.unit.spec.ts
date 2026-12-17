import { expect, it, vi } from 'vitest'
import { getSection } from '@/site/sections'
import { resolvedSection, sectionCardsForSite } from '@/site/sectionContent'

vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({
  getPayload: async () => {
    throw new Error('offline')
  },
}))

it('M2-T01 retains rescue page headings and home links when section-content is unavailable', async () => {
  const advice = getSection('sealrescue', 'what-to-do')!
  await expect(resolvedSection(advice, 'ru')).resolves.toEqual({ ...advice, cover: null })
  await expect(sectionCardsForSite('sealrescue', 'en')).resolves.toContainEqual({
    ...advice,
    cover: null,
  })
  await expect(sectionCardsForSite('sealife', 'en')).rejects.toThrow('offline')
})

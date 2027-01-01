import data from './niche.json'
import type { Niche } from './nicheSchema'
import type { SiteId } from './config'

export type { Niche } from './nicheSchema'

/** One profile is compiled per deployment. The strict check stays out of client code. */
export const niche = data as Niche

export function siteForHost(profile: Niche, host: string): SiteId {
  const name = host.toLowerCase().split(':')[0].replace(/\.$/, '')
  for (const id of ['sealife', 'sealrescue'] as const) {
    const domain = profile.sites[id].domain
    if (name === domain || name.endsWith('.' + domain)) return id
  }
  return name.split('.').includes(profile.rescuePreviewLabel) ? 'sealrescue' : 'sealife'
}

/** A copied project never imports the previous subject's example articles or glossary. */
export function seedPlan(profile: Niche) {
  const original = profile.id === 'pinnipeds'
  return {
    examples: original,
    glossary: original && profile.glossary === 'pinnipeds',
    games: original ? new Set(profile.games) : new Set<string>(),
  }
}

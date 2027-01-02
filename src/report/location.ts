import { sites } from '../site/config'

// URLs are stored for a human moderator. No server request, no private paths, query strings,
// credentials, encoded characters or control characters in submitted links.
const domains = new Set(Object.values(sites).flatMap(({ domain }) => [domain, 'www.' + domain]))
const path =
  /^\/(?:(?:en|ru)(?:\/[a-z0-9][a-z0-9_-]*)*|de\/(?:legal-notice|terms|cookies|privacy)|games\/[a-z0-9-]+\/index\.html)\/?(?:#[a-zA-Z0-9_-]+)?$/

export function publicLocation(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length > 512 || !raw.startsWith('https://')) return false
  try {
    const url = new URL(raw)
    return (
      domains.has(url.hostname) &&
      path.test(url.pathname + url.hash) &&
      raw === 'https://' + url.hostname + url.pathname + url.hash
    )
  } catch {
    return false
  }
}

export function reviewKind(collection: unknown) {
  if (collection === 'site-notice') return 'notice'
  if (collection === 'site-appeal') return 'appeal'
  return null
}

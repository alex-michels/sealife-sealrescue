import { isDeepStrictEqual } from 'node:util'
import type { ResearcherProposal, SourceSnapshot } from './researcherContract'
import { MIN_SOURCE_TRUST, type ResearchSource } from './sourcePolicy'

type VerificationInput = {
  target: Record<string, unknown> | null
  sources: readonly ResearchSource[]
  snapshots: readonly SourceSnapshot[]
}
type Change = ResearcherProposal['diff'][number]
type Citation = { text: string; quote: string; source: ResearchSource }
const MAX_SNAPSHOT_AGE = 24 * 60 * 60 * 1000

const socialDomains: Record<string, string[]> = {
  facebook: ['facebook.com'],
  instagram: ['instagram.com'],
  tiktok: ['tiktok.com'],
  linkedin: ['linkedin.com'],
  youtube: ['youtube.com'],
  vk: ['vk.com'],
  telegram: ['t.me'],
  x: ['x.com', 'twitter.com'],
}

function webAddress(value: unknown, allowHTTP = false) {
  if (typeof value !== 'string' || /[\s\\]/u.test(value)) return null
  const url = URL.parse(value)
  if (
    !url ||
    (url.protocol !== 'https:' && !(allowHTTP && url.protocol === 'http:')) ||
    url.port ||
    url.username ||
    url.password ||
    url.hash ||
    !url.hostname.includes('.')
  )
    return null
  return { domain: url.hostname.replace(/^www\./, ''), path: url.pathname, query: url.search }
}

// Payload adds a row ID to social links. It is not part of a Researcher fact.
function comparable(field: string, value: unknown): unknown {
  if (field !== 'socialLinks') return value ?? null
  if (!Array.isArray(value)) return value ?? []
  return value.map((row: unknown) => {
    if (!row || typeof row !== 'object' || !('url' in row) || !('platform' in row)) return row
    return { platform: row.platform, url: row.url }
  })
}

function canonicalSlug(name: string) {
  return name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

// Check the boundaries in the full page, not just a model-selected substring.
function wholeValue(text: string, start: number, value: string, field: string) {
  const left = text.slice(0, start)
  const right = text.slice(start + value.length)
  // Avoid attributing a contact for “North Example Rescue” to “Example Rescue”.
  if (field === 'name')
    return /(?:^|[\r\n|,;:.!?–—])\s*$/u.test(left) && !/^[\p{L}\p{N}_-]/u.test(right)
  if (left && !/[\s"'(]$/u.test(left)) return false
  if (field === 'address' || field === 'country' || field === 'region') {
    // A postcode or locality often follows a street on the next line.
    if (field === 'address' && /[,;-]$/u.test(value)) return false
    return /^\s*(?:$|[;|]|\.(?:\s|$)|(?:phone|tel|e-?mail|website|address|country|region):)/i.test(
      right,
    )
  }
  if (right && !/^(?:\s|[.,;:!?)"'](?:\s|$))/u.test(right)) return false
  if (field === 'phone') {
    // Neither a local suffix of an international number nor a dropped extension is safe.
    return (
      !/[\d+().-]\s*$/u.test(left) &&
      !/^[\s,;:."')]*(?:[\d(+/#-]|ext(?:ension)?\b|x\s*[:.]?\s*\d|доб(?:авочный)?[.\s:]*\d)/iu.test(
        right,
      )
    )
  }
  return true
}

const obsolete =
  /\b(?:old|former|outdated|previous|disconnected|invalid|archived|obsolete|no longer|not in use|do not (?:call|use)|replaced)\b|устарел|прежн|не звоните|не используйте|больше не/iu
// Only small, recognisable contact blocks. A random sentence mentioning a
// centre, a second institution, and then a number is not attribution.
const labels: Record<string, RegExp> = {
  phone: /^(?:(?:main |rescue |office )?(?:hotline|call|tel|telephone|phone|mobile|contact))?$/i,
  email: /^(?:e-?mail(?: address)?|contact)?$/i,
  website: /^(?:website|site|official website)?$/i,
  address: /^(?:(?:postal |street |office )?address)$/i,
  region: /^region$/i,
  country: /^country$/i,
  socialLinks: /^(?:facebook|instagram|tiktok|linkedin|youtube|vk|telegram|twitter|x)?$/i,
}

function contactLabel(field: string, gap: string) {
  if (gap.length > 100) return false
  const label = gap.replace(/^[\s.,;:|()–—-]+|[\s.,;:|()–—-]+$/gu, '')
  return labels[field]?.test(label) ?? false
}

function supports({ quote, text }: Citation, name: string, field: string, value: string) {
  const quoteStart = text.indexOf(quote)
  if (quoteStart < 0 || !value || value !== value.trim() || !quote.includes(value)) return false
  // A short quote repeated in different contexts cannot identify the intended statement.
  if (field !== 'name' && text.lastIndexOf(quote) !== quoteStart) return false
  const start = quoteStart + quote.lastIndexOf(value)
  const named = text.lastIndexOf(name, start)
  if (named < 0 || !wholeValue(text, named, name, 'name') || !wholeValue(text, start, value, field))
    return false
  if (field === 'address' && start === named) {
    if (!/^[,\r\n]/.test(value.slice(name.length))) return false
  } else if (field !== 'name') {
    const gap = text.slice(named + name.length, start)
    if (start < named + name.length || !contactLabel(field, gap)) return false
  }
  return !obsolete.test(text.slice(Math.max(0, named - 40), start + value.length + 40))
}

// Check even pages omitted by the model. An ambiguous general contact needs human triage.
function conflicts(field: string, value: string, pages: readonly SourceSnapshot[]) {
  for (const { text } of pages) {
    if (field === 'phone') {
      for (const [number] of text.matchAll(/\+?\d[\d ().-]{5,32}\d/g)) {
        if (number.replace(/\D/g, '') !== value.replace(/\D/g, '')) return true
      }
    } else if (field === 'email') {
      for (const [email] of text.matchAll(/[\w.+%-]{1,64}@[\w.-]{1,253}\.[a-z]{2,63}/gi)) {
        if (email.toLowerCase() !== value.toLowerCase()) return true
      }
    } else if (field === 'website') {
      for (const [, url] of text.matchAll(/\b(?:website|site)\s*:\s*(https?:\/\/[^\s;|]+)/gi)) {
        if (url !== value) return true
      }
    } else if (field === 'address') {
      for (const match of text.matchAll(/\baddress\s*:\s*/gi)) {
        const index = match.index + match[0].length
        if (!text.startsWith(value, index) || !wholeValue(text, index, value, field)) return true
      }
    }
  }
  return false
}

function socialEvidence(
  change: Extract<Change, { field: 'socialLinks' }>,
  citations: Citation[],
  name: string,
) {
  const previous = comparable('socialLinks', change.from)
  if (
    !Array.isArray(previous) ||
    !previous.every((old: unknown) => change.to.some((link) => isDeepStrictEqual(old, link)))
  )
    return false
  const additions = change.to.filter(
    (link) => !previous.some((old: unknown) => isDeepStrictEqual(old, link)),
  )
  if (
    !additions.length ||
    new Set(change.to.map(({ platform }) => platform)).size !== change.to.length
  )
    return false
  for (const { platform, url } of additions) {
    const parsed = webAddress(url)
    if (
      !parsed ||
      parsed.query ||
      parsed.path === '/' ||
      /^\/(?:share|sharer|login|redirect|intent)(?:[./]|$)/i.test(parsed.path) ||
      !socialDomains[platform]?.includes(parsed.domain)
    )
      return false
    if (!citations.some((citation) => supports(citation, name, 'socialLinks', url))) return false
  }
  return citations.every((citation) =>
    additions.some(({ url }) => supports(citation, name, 'socialLinks', url)),
  )
}

const closure =
  /^\s+(?:(?:has |is |will be )(?:temporarily |permanently )?closed|has suspended (?:admissions|operations)|is no longer accepting (?:animals|seals))(?=[.!;,\s]|$)/i

function reviewSignal(
  proposal: ResearcherProposal,
  citation: Citation,
  name: string,
  website: unknown,
) {
  const { quote, text, source } = citation
  const index = quote.indexOf(name)
  const offset = text.indexOf(quote)
  if (index < 0 || offset < 0 || !wholeValue(text, offset + index, name, 'name')) return false
  if (proposal.proposalType === 'broken_link') {
    if (source.type !== 'official' || typeof website !== 'string' || !webAddress(website, true))
      return false
    const start = quote.indexOf(website)
    return (
      start >= index + name.length &&
      contactLabel('website', quote.slice(index + name.length, start)) &&
      wholeValue(text, offset + start, website, 'website') &&
      /^(?:\s+(?:is )?(?:no longer in use|unavailable|discontinued|offline)|\s+has moved)(?=[.!;,\s]|$)/i.test(
        quote.slice(start + website.length),
      )
    )
  }
  if (source.type !== 'news' && source.type !== 'official') return false
  return (
    closure.test(quote.slice(index + name.length)) &&
    closure.test(text.slice(offset + index + name.length))
  )
}

/** M2-T08. Follows validateResearcherProposal (shape, verbatim evidence and SHA-256).
 * A passing result is a suggestion for a person, never a verified record.
 */
export function verifyResearcherFacts(
  proposal: ResearcherProposal | null,
  { target, sources, snapshots }: VerificationInput,
  now: Date = new Date(),
): ResearcherProposal | null {
  if (!proposal || !Number.isFinite(now.getTime()) || !proposal.confidence) return null
  const isNew = proposal.proposalType === 'new_center'
  if (isNew !== (target === null)) return null
  if (
    target &&
    (typeof target.id !== 'number' ||
      !Number.isSafeInteger(target.id) ||
      target.id <= 0 ||
      String(target.id) !== proposal.targetId)
  )
    return null
  const name = isNew ? proposal.diff.find((d) => d.field === 'name')?.to : target?.name
  if (typeof name !== 'string' || !name.trim() || name !== name.trim()) return null
  const statusOnly = proposal.diff.length === 1 && proposal.diff[0].field === 'status'
  if (proposal.proposalType === 'broken_link' && !statusOnly) return null
  if (
    isNew &&
    !proposal.diff.some(({ field }) => ['website', 'phone', 'email', 'address'].includes(field))
  )
    return null

  const byId = new Map(sources.map((source) => [source.id, source]))
  const pages = new Map(snapshots.map((snapshot) => [snapshot.sourceId, snapshot]))
  if (byId.size !== sources.length || pages.size !== snapshots.length || pages.size !== byId.size)
    return null
  for (const reference of proposal.sources) {
    const page = pages.get(reference.sourceId)
    if (!page || page.checkedAt !== reference.checkedAt || page.url !== reference.url) return null
  }
  const official: SourceSnapshot[] = []
  for (const snapshot of snapshots) {
    const source = byId.get(snapshot.sourceId)
    const age = now.getTime() - Date.parse(snapshot.checkedAt)
    if (
      !source ||
      !webAddress(source.url) ||
      source.url !== snapshot.url ||
      !Number.isFinite(source.trustLevel) ||
      (source.trustLevel ?? 0) < MIN_SOURCE_TRUST ||
      !Number.isFinite(age) ||
      age < 0 ||
      age > MAX_SNAPSHOT_AGE
    )
      return null
    if (!statusOnly && (source.type === 'official' || source.type === 'news')) {
      const { text } = snapshot
      // Do not propose contact edits alongside an unresolved suspension notice.
      for (let i = text.indexOf(name); i !== -1; i = text.indexOf(name, i + name.length)) {
        if (closure.test(text.slice(i + name.length))) return null
      }
    }
    if (source.type === 'official' && snapshot.text.includes(name)) official.push(snapshot)
  }

  let confidence = Math.min(proposal.confidence, statusOnly ? 0.6 : isNew ? 0.85 : 0.95)
  let domain = webAddress(target?.website, true)?.domain
  for (const change of proposal.diff) {
    const { field, to } = change
    if (
      isNew
        ? change.from !== null
        : !isDeepStrictEqual(comparable(field, target?.[field]), comparable(field, change.from))
    )
      return null
    if (to === null || isDeepStrictEqual(comparable(field, change.from), to)) return null
    const citations: Citation[] = []
    for (const claim of proposal.evidence.filter((entry) => entry.field === field)) {
      const source = byId.get(claim.sourceId)
      const page = pages.get(claim.sourceId)
      if (!source || !page) return null
      if (!statusOnly) {
        if (source.type !== 'official') return null
        const citedDomain = webAddress(source.url)?.domain
        if (domain && domain !== citedDomain) return null
        domain = citedDomain
      }
      confidence = Math.min(confidence, source.trustLevel ?? 0)
      citations.push({ text: page.text, quote: claim.quote, source })
    }
    if (!citations.length) return null
    if (field === 'status') {
      if (
        !statusOnly ||
        isNew ||
        to !== 'needs_check' ||
        !citations.every((c) => reviewSignal(proposal, c, name, target?.website))
      )
        return null
    } else if (field === 'socialLinks') {
      if (!socialEvidence(change, citations, name)) return null
    } else if (field === 'name' || field === 'slug') {
      if (!isNew || (field === 'slug' && to !== canonicalSlug(name))) return null
      if (!citations.every((citation) => supports(citation, name, 'name', name))) return null
    } else {
      if (typeof to !== 'string') return null
      if (field === 'website') {
        const proposed = webAddress(to)
        if (!proposed || proposed.query || proposed.domain !== domain) return null
      }
      if (
        field === 'phone' &&
        (!/^\+?[\d ().-]+$/.test(to) || !/^\d{7,15}$/.test(to.replace(/\D/g, '')))
      )
        return null
      if (field === 'address' && (to === name || !/\p{L}/u.test(to) || !/\s/.test(to))) return null
      if ((field === 'country' || field === 'region') && !/^[\p{L}\p{M} .’'-]+$/u.test(to))
        return null
      if (!citations.every((citation) => supports(citation, name, field, to))) return null
      if (conflicts(field, to, official)) return null
    }
  }
  return { ...proposal, confidence }
}

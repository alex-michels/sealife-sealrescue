import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { validateResearcherProposal, type ResearcherProposal } from '@/agents/researcherContract'
import { verifyResearcherFacts } from '@/agents/researcherVerification'
import type { ResearchSource } from '@/agents/sourcePolicy'
import example from '../../docs/agents/researcher-example.json'
import snapshot from '../../docs/agents/researcher-example-snapshot.json'

// Offline fixtures. Include the real v1 contract check so that a passing substring or
// stale claim in these tests has already passed the snapshot and verbatim-quote checks.
const now = new Date('2026-09-10T00:00:00Z')
const name = 'Example Seal Rescue'
const website = 'https://seals.example/'
const phone = '+1 555 010 1234'
const email = 'contact@seals.example'
const center = { id: 101, name, website, status: 'active' }
const source: ResearchSource = {
  id: 1,
  url: website + 'contact',
  type: 'official',
  trustLevel: 0.9,
}

type Claim = { field: string; to: unknown; from?: unknown; quote: string }
type Options = {
  target?: Record<string, unknown> | null
  type?: ResearcherProposal['proposalType']
  publisher?: ResearchSource['type']
  trust?: number
  checkedAt?: string
  text?: string
  secondPage?: string
  confidence?: number
}

function verify(claims: Claim[], options: Options = {}) {
  const text = options.text ?? [...new Set(claims.map(({ quote }) => quote))].join(' | ')
  const checkedAt = options.checkedAt ?? now.toISOString()
  const target = options.target === undefined ? center : options.target
  const sources = [
    { ...source, type: options.publisher ?? source.type, trustLevel: options.trust ?? 0.9 },
  ]
  const snapshots = [{ sourceId: 1, url: source.url, checkedAt, text }]
  if (options.secondPage) {
    sources.push({ ...sources[0], id: 2, url: website + 'other' })
    snapshots.push({ ...snapshots[0], sourceId: 2, url: sources[1].url, text: options.secondPage })
  }
  const proposal = validateResearcherProposal(
    {
      ...example,
      proposalType: options.type ?? (target ? 'center_update' : 'new_center'),
      targetId: target ? '101' : null,
      diff: claims.map(({ field, to, from }) => ({ field, to, from: from ?? null })),
      evidence: claims.map(({ field, quote }) => ({ field, sourceId: 1, quote })),
      sources: [
        {
          sourceId: 1,
          url: source.url,
          checkedAt,
          snapshotHash: createHash('sha256').update(text).digest('hex'),
        },
      ],
      confidence: options.confidence ?? 0.99,
    },
    snapshots,
    now,
  )
  return verifyResearcherFacts(proposal, { target, sources, snapshots }, now)
}

const telephone = { field: 'phone', to: phone, quote: `${name} Phone: ${phone}` }
const review = {
  field: 'status',
  from: 'active',
  to: 'needs_check',
  quote: `${name} is temporarily closed.`,
}

describe('M2-T08 — contact evidence', () => {
  it('accepts a contact block after a heading and rejects incomplete multi-line addresses', () => {
    const quote = name + '\nPhone: ' + phone
    expect(verify([{ ...telephone, quote }], { text: 'Contact\n' + quote })).toMatchObject({
      confidence: 0.9,
    })
    const street = '10 Test Way'
    const to = street + '\nFiction Bay 12345'
    const text = name + '\nAddress: ' + to + '\nPhone: ' + phone
    expect(verify([{ field: 'address', to, quote: to }], { text })).toMatchObject({
      confidence: 0.9,
    })
    expect(verify([{ field: 'address', to: street, quote: street }], { text })).toBeNull()
  })

  it.each([', ext. 35', ' x 35', ' extension 35', ' #35', '; доб. 35', '\nExt: 35'])(
    'rejects phone numbers missing a trailing extension %s',
    (suffix) => {
      expect(verify([telephone], { text: telephone.quote + suffix })).toBeNull()
    },
  )

  it('accepts a complete address at the time of the documented capture', () => {
    const proposal = validateResearcherProposal(example, [snapshot], now)
    const input = {
      target: { id: 101, name: 'Seal Rescue Ireland', address: null },
      sources: [{ ...source, url: snapshot.url }],
      snapshots: [snapshot],
    }
    expect(verifyResearcherFacts(proposal, input, now)).toEqual({ ...example, confidence: 0.9 })
    expect(verifyResearcherFacts(null, input, now)).toBeNull()
    expect(verifyResearcherFacts(proposal, { ...input, sources: [] }, now)).toBeNull()
    expect(verifyResearcherFacts(proposal, { ...input, sources: [source] }, now)).toBeNull()
  })

  it.each([
    telephone,
    { field: 'email', to: email, quote: `${name} Email: ${email}` },
    {
      field: 'website',
      to: website + 'help',
      from: website,
      quote: `${name} Website: ${website}help`,
    },
    {
      field: 'address',
      to: '10 Test Way, Fiction Bay',
      quote: `${name} Address: 10 Test Way, Fiction Bay`,
    },
  ])('supports a whole official $field and never raises confidence', (claim) => {
    expect(verify([claim], { confidence: 0.82 })).toMatchObject({ confidence: 0.82 })
  })

  it.each(['news', 'social', 'manual'] as const)('does not trust %s for contacts', (publisher) => {
    expect(verify([telephone], { publisher, trust: 1 })).toBeNull()
  })

  it.each([
    { target: { ...center, id: 102 } },
    { target: { ...center, name: 'Another Centre' } },
    { target: { ...center, website: 'https://other.example/' } },
    { target: { ...center, phone: 'previous edit' } },
    { trust: 0.79 },
    { checkedAt: '2026-09-08T23:59:59Z' },
    { secondPage: `${name} Tel: +1 555 010 7654` },
    { secondPage: review.quote },
    { text: `North ${telephone.quote}` },
    { text: `Do not call ${telephone.quote}` },
    { text: `${telephone.quote} (disconnected)` },
  ])('abstains on stale, ambiguous or mismatched context %#', (options) => {
    expect(verify([telephone], options)).toBeNull()
  })

  it.each([
    ['phone', phone, `${phone}9`],
    ['phone', phone, `${phone} 321`],
    ['phone', phone, `${phone} ext 4`],
    ['phone', '555 010 1234', phone],
    ['email', email, 'other+' + email],
    ['email', email, email + '.org'],
    ['website', website, website + 'other'],
    ['website', 'https://seals.example', 'https://seals.example.invalid/'],
    ['website', website, 'https://other.example/?url=' + website],
    ['address', '10 Test Way', '10 Test Way, Fiction Bay'],
  ])('checks the full %s token in the page, not just a clipped quote (%#)', (field, to, full) => {
    expect(
      verify([{ field, to, quote: to }], { text: `${name} ${full}`, target: { id: 101, name } }),
    ).toBeNull()
  })

  it('rejects invented, obsolete, foreign, or disputed facts even with real quotations', () => {
    expect(verify([{ ...telephone, to: '+1 555 010 9999' }])).toBeNull()
    expect(verify([{ ...telephone, quote: name }], { text: telephone.quote })).toBeNull()
    expect(verify([{ ...telephone, quote: `${name} Other Office Phone: ${phone}` }])).toBeNull()
    expect(verify([{ ...telephone, quote: `${name} Fax: ${phone}` }])).toBeNull()
    expect(verify([{ field: 'address', to: name, quote: name }])).toBeNull()
    expect(verify([{ field: 'country', to: 'Rescue', quote: name }])).toBeNull()
    expect(verify([{ field: 'location', to: [1, 2], quote: `${name} 1, 2` }])).toBeNull()
    expect(
      verify([{ field: 'phone', to: null, from: phone, quote: telephone.quote }], {
        target: { ...center, phone },
      }),
    ).toBeNull()
    expect(
      verify([{ field: 'email', to: email, quote: `${name} Email: ${email}` }], {
        secondPage: `${name} Email: different@seals.example`,
      }),
    ).toBeNull()
    expect(
      verify([
        {
          field: 'website',
          from: website,
          to: 'https://other.example/',
          quote: `${name} Website: https://other.example/`,
        },
      ]),
    ).toBeNull()
    expect(
      verify([{ field: 'address', to: '10 Test Way', quote: `${name} Address: 10 Test Way` }], {
        secondPage: `${name} Address: 12 Test Way`,
      }),
    ).toBeNull()
  })

  it('binds each added profile to its platform and preserves existing links', () => {
    const previous = { platform: 'instagram', url: 'https://www.instagram.com/seals' }
    const link = { platform: 'facebook', url: 'https://www.facebook.com/example-seals' }
    const target = { ...center, socialLinks: [{ ...previous, id: 'payload-row-id' }] }
    const change = {
      field: 'socialLinks',
      from: [previous],
      to: [previous, link],
      quote: `${name} Facebook: ${link.url}`,
    }
    expect(verify([change], { target })).not.toBeNull()
    expect(verify([{ ...change, to: [link] }], { target })).toBeNull()
    expect(
      verify([{ ...change, to: [previous, { ...link, platform: 'vk' }] }], { target }),
    ).toBeNull()
    expect(
      verify(
        [{ ...change, to: [previous, link, { platform: 'vk', url: 'https://vk.com/seals' }] }],
        { target },
      ),
    ).toBeNull()
  })
})

describe('M2-T08 — centre identity and status', () => {
  const identity = [
    { field: 'name', to: name, quote: name },
    { field: 'slug', to: 'example-seal-rescue', quote: name },
    { field: 'country', to: 'Exampleland', quote: `${name} Country: Exampleland` },
  ]
  it('needs a named new centre with a canonical slug, country and contact', () => {
    const changes = [...identity, telephone]
    const options = { target: null, text: `${identity[2].quote} | ${telephone.quote}` }
    expect(verify(changes, options)).toMatchObject({ proposalType: 'new_center', confidence: 0.85 })
    expect(verify(identity, options)).toBeNull()
    expect(
      verify(
        changes.map((d) => (d.field === 'slug' ? { ...d, to: 'another-center' } : d)),
        options,
      ),
    ).toBeNull()
    expect(verify(changes, { ...options, publisher: 'news' })).toBeNull()
  })

  it('only accepts a news signal to request investigation of the named centre', () => {
    expect(verify([review], { publisher: 'news' })).toMatchObject({ confidence: 0.6 })
    expect(
      verify([{ ...review, quote: `${name} is not closed` }], { publisher: 'news' }),
    ).toBeNull()
    expect(verify([{ ...review, to: 'link_broken' }])).toBeNull()
    expect(verify([review, telephone])).toBeNull()
    expect(
      verify([{ ...review, from: 'needs_check', to: 'active' }], {
        target: { ...center, status: 'needs_check' },
      }),
    ).toBeNull()
  })

  it('requires an official notice about the current exact URL to flag a broken link', () => {
    const claim = { ...review, quote: `${name} Website: ${website} is no longer in use.` }
    const type = 'broken_link'
    expect(verify([claim], { type })).toMatchObject({ confidence: 0.6 })
    expect(verify([claim], { type, publisher: 'news' })).toBeNull()
    expect(verify([claim], { type, target: { ...center, website: website + 'new' } })).toBeNull()
    expect(verify([review], { type })).toBeNull()
    expect(verify([telephone], { type })).toBeNull()
    expect(
      verify([{ ...claim, quote: `${name} Other Centre ${website} is offline` }], { type }),
    ).toBeNull()
    expect(
      verify([{ ...claim, quote: `${name} Website: ${website} is not offline` }], { type }),
    ).toBeNull()
  })
})

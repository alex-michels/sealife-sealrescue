import { describe, expect, it } from 'vitest'
import type { RescueCenter, Source } from '@/payload-types'
import {
  centerSlug,
  coordinates,
  directions,
  externalURL,
  phoneLink,
  publicCenter,
} from '@/rescue/directory'

const date = '2026-01-03T00:00:00.000Z'
const now = Date.parse(date)
const center: RescueCenter = {
  id: 1,
  name: 'Test',
  country: 'GB',
  slug: 'test',
  updatedAt: date,
  createdAt: date,
  verificationScore: 0.9,
  status: 'active',
  verifiedByHumanAt: date,
  verifiedByAgentAt: date,
  website: 'https://org.example',
  sources: [2],
}
const source: Source = {
  id: 2,
  type: 'official',
  url: 'https://org.example/staff?key=private',
  trustLevel: 0.9,
  updatedAt: date,
  createdAt: date,
  lastFetchedAt: date,
  notes: 'private',
}

describe('M2-T02 · published directory projection', () => {
  it('only credits human-reviewed records with recent, high-trust official evidence', () => {
    const result = publicCenter(center, [source], now)
    expect(result.status).toBe('active')
    expect(result.sourceOrigins).toEqual(['https://org.example'])
    expect(result.verifiedByHumanAt).toBe(date)
    expect(result.verifiedByAgentAt).toBe(date)
    expect(JSON.stringify(result)).not.toContain('private')
    for (const override of [
      { verificationScore: 0.1 },
      { verifiedByHumanAt: null },
      { verifiedByHumanAt: 'not a date' },
      { verifiedByHumanAt: '2030-01-01' },
    ]) {
      expect(publicCenter({ ...center, ...override }, [source], now)).toMatchObject({
        status: 'needs_check',
        verifiedByAgentAt: null,
        verifiedByHumanAt: null,
      })
    }
    for (const sources of [
      [],
      [{ ...source, trustLevel: 0.4 }],
      [{ ...source, lastFetchedAt: '2020-01-01' }],
      [{ ...source, type: 'social' as const }],
    ]) {
      expect(publicCenter(center, sources, now).status).toBe('needs_check')
    }
    expect(publicCenter(center, [source], now + 91 * 86400000).status).toBe('needs_check')
    expect(publicCenter({ ...center, status: 'link_broken' }, [source], now)).toMatchObject({
      status: 'link_broken',
      website: null,
      verifiedByHumanAt: null,
    })
  })

  it('does not turn unsupported links or ambiguous phone numbers into actions', () => {
    for (const url of [
      '//host.example',
      'javascript:alert(0)',
      'https://user:pass@org.example',
      'http://[',
      'https://localhost',
    ])
      expect(externalURL(url)).toBeNull()
    for (const phone of [null, '', 'call', '+44 (0) 123456', '12345;456', '12345 / 23456'])
      expect(phoneLink(phone)).toBeNull()
    expect(phoneLink('020 1234-5678')).toBe('tel:02012345678')
    expect(phoneLink('+1 (555) 123-4567')).toBe('tel:+15551234567')
    const record = publicCenter(
      {
        ...center,
        socialLinks: [
          { platform: 'vk', url: 'data:text/html,hi' },
          { platform: 'other', url: 'https://org.example/contact' },
        ],
      },
      [],
      now,
    )
    expect(record.socialLinks).toEqual([{ platform: 'other', url: 'https://org.example/contact' }])
    expect(record.phoneHref).toBeNull()
  })

  it('does not estimate coordinates or send visitors to a country centroid', () => {
    expect(coordinates([0, 0])).toEqual([0, 0])
    expect(coordinates([181, 20])).toBeNull()
    expect(coordinates([22, 91])).toBeNull()
    expect(coordinates([NaN, 2])).toBeNull()
    expect(directions(center)).toBeNull()
    expect(directions({ ...center, location: [-8, 43] })).toContain('to=43%2C-8')
    expect(directions({ ...center, address: 'A & B' })).toContain('A%20%26%20B%2C%20GB')
    for (const slug of ['../foo', 'a/b', 'a?b', '.', '%2F', 'a#b'])
      expect(centerSlug(slug)).toBe(false)
    expect(centerSlug('a-b-1')).toBe(true)
  })
})

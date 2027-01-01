import { expect, it } from 'vitest'
import { fingerprint, scopeFor } from '@/rescue/verification'
import type { RescueCenter } from '@/payload-types'

it('EU-11 · the same JSON object with reordered keys keeps its signature, changed text does not', () => {
  const root = {
    type: 'root',
    version: 1,
    indent: 0,
    format: '' as const,
    direction: 'ltr' as const,
    children: [{ type: 'text', text: 'Example', version: 1 }],
  }
  const check = {
    field: 'description' as const,
    scope: 'ru' as const,
    checkedAt: '2026-12-01T00:00:00Z',
    source: 12,
    confidence: 1,
  }
  const value = (description: RescueCenter['description']) =>
    fingerprint({ description }, check, 'https://center.example/description')
  const expected = value({ root })
  expect(expected).toMatch(/^[a-f0-9]{64}$/)
  expect(
    value({ root: { ...root, children: [{ version: 1, text: 'Example', type: 'text' }] } }),
  ).toBe(expected)
  expect(
    value({ root: { ...root, children: [{ version: 1, text: 'Changed', type: 'text' }] } }),
  ).not.toBe(expected)
  expect(value({ root: { ...root, children: [] } })).toBeNull()
  expect(scopeFor('description', 'ru')).toBe('ru')
  expect(scopeFor('description', 'en')).toBe('en')
  expect(scopeFor('phone', 'ru')).toBe('shared')
})

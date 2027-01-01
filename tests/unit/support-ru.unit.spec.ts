import { expect, it } from 'vitest'
import { supportLinks, projectSupport } from '@/support/channels'

const revision = '1'.repeat(64)
const today = '2027-01-01'
const channels = [
  { provider: 'boosty', account: 'fixture-editor' },
  { provider: 'vk', community: '123456789' },
  { provider: 'stars', bot: 'fixture_test_bot' },
  { provider: 'yookassa', invoice: 'fixture-invoice', reusable: true },
]
const input = {
  revision,
  checkedOn: today,
  validThrough: '2027-02-01',
  operatorApproved: true,
  providers: channels,
}

it('M3-T08 · accepts only approved destinations, with no embedded payment widget', () => {
  const links = supportLinks('ru', JSON.stringify(input), revision, today)
  expect(links.map((l) => new URL(l.href).hostname)).toEqual([
    'boosty.to',
    'vk.com',
    't.me',
    'yookassa.ru',
  ])
  expect(links[2].href).toBe('https://t.me/fixture_test_bot?start=support')
  expect(links[3].kind).toBe('payment')
  expect(supportLinks('en', JSON.stringify(input), revision, today)).toEqual([])
  expect(supportLinks('ru', JSON.stringify(input), null, today)).toEqual([])
  expect(supportLinks('ru', '{', revision, today)).toEqual([])
  expect(supportLinks('ru', undefined, revision, today)).toEqual([])
  expect(projectSupport().enabled).toBe(false)
})
it('M3-T08 · rejects stale terms, tracking URLs, unreviewed payment links and one-time invoices', () => {
  for (const patch of [
    { operatorApproved: false },
    { revision: '2'.repeat(64) },
    { validThrough: '2026-12-31' },
    { checkedOn: '2027-01-02' },
    { checkedOn: '2027-02-30' },
    { providers: [] },
    { providers: [channels[0], channels[0]] },
    { providers: [{ provider: 'vk', community: '-1' }] },
    { providers: [{ ...channels[3], reusable: false }] },
    { providers: [{ ...channels[1], email: 'not-collected' }] },
    { providers: [{ provider: 'stars', bot: 'public_user' }] },
    { providers: [{ provider: 'boosty', account: 'https://untrusted.test' }] },
    { providers: [{ provider: 'yookassa', invoice: 'valid-id?next=1', reusable: true }] },
    { token: 'unexpected' },
  ]) {
    expect(supportLinks('ru', JSON.stringify({ ...input, ...patch }), revision, today)).toEqual([])
  }
})

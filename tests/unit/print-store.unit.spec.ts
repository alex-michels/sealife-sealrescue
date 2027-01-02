import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import PrintPage, { generateMetadata } from '@/app/(frontend)/[site]/[locale]/shop/tide-window/page'
import { artRevision, reviewedShop, printStore, printPath } from '@/support/printStore'

vi.mock('next/server', () => ({ connection: async () => {} }))
vi.mock('@/site/legalReadiness', () => ({
  legalReadiness: () => ({ revision: '1'.repeat(64), problems: [] }),
}))
const data = vi.hoisted(() => ({ store: {} as Record<string, unknown> }))
vi.mock('@/support/print-store.json', () => ({ default: data.store }))
afterEach(() => {
  vi.useRealTimers()
  for (const key of Object.keys(data.store)) delete data.store[key]
})
const approved = {
  item: 'tide-window-tote',
  seller: 'Example Art Studio',
  shop: 'studio-fixture',
  artwork: artRevision,
  legalRevision: '1'.repeat(64),
  checkedOn: '2027-01-01',
  validThrough: '2027-01-20',
  sellerVerified: true,
  standaloneSeller: true,
  listingVerified: true,
  sampleApproved: true,
  termsAndReturnsReviewed: true,
  productSafetyReviewed: true,
  privacyReviewed: true,
  noCustomerDataShared: true,
  rightsApproved: true,
  operatorApproved: true,
}
const props = (locale: string, site = 'sealife') => ({ params: Promise.resolve({ locale, site }) })

it('M4-T03 · rejects unapproved sellers, arbitrary domains, stale art and legal revisions', () => {
  const ready = (change: Record<string, unknown>) =>
    reviewedShop({ ...approved, ...change }, approved.legalRevision, '2027-01-12')
  expect(ready({})).toEqual({
    seller: approved.seller,
    href: 'https://studio-fixture.printify.me/',
    checkedOn: approved.checkedOn,
  })
  expect(reviewedShop(approved, null, '2027-01-12')).toBeNull()
  expect(printStore()).toBeNull()
  for (const shop of [
    'www',
    'admin',
    'xn--offer',
    'evil.test',
    'store/redirect',
    'shop@foo',
    'https://shop',
    'shop?utm_source=x',
    '../other',
    '-name',
    'name-',
  ])
    expect(ready({ shop })).toBeNull()
  for (const entry of [
    { checkedOn: '2027-01-16' },
    { validThrough: '2027-01-08' },
    { validThrough: '2027-11-01' },
    { legalRevision: '3'.repeat(64) },
    { artwork: 'unknown' },
    { seller: 'reader@example.com' },
    { item: 'other' },
    { url: 'https://other.invalid' },
  ])
    expect(ready(entry)).toBeNull()
  for (const [key, value] of Object.entries(approved))
    if (value === true) expect(ready({ [key]: false })).toBeNull()
})

it('M4-T03 · both media languages show one disclosed external destination and local artwork only', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2027-01-12T00:00:00.000Z'))
  await expect(PrintPage(props('en'))).rejects.toThrow()
  Object.assign(data.store, approved)
  for (const locale of ['ru', 'en']) {
    const html = renderToStaticMarkup(await PrintPage(props(locale)))
    expect(html).toContain(approved.seller)
    expect(html).toContain(locale === 'ru' ? 'Реклама' : 'Advertisement')
    expect(html).toContain('src="/brand/sealife/tide-window.svg"')
    expect(html).toContain('href="/' + locale + '/privacy"')
    expect(html).toContain('href="/' + locale + '/terms"')
    expect(html).toContain('rel="noopener noreferrer nofollow sponsored"')
    expect(html.toLowerCase()).toContain('referrerpolicy="no-referrer"')
    expect(html.match(/https:/g)).toHaveLength(1)
    expect(html).toContain('href="https://studio-fixture.printify.me/"')
    expect(html).not.toMatch(/<(?:form|input|iframe|script)\b/i)
    const metadata = await generateMetadata(props(locale))
    expect(metadata.robots).toEqual({ index: false, follow: false })
    expect(metadata.alternates?.canonical).toContain('/' + locale + printPath)
  }
  for (const p of [
    props('ru', 'sealrescue'),
    props('en', 'sealrescue'),
    props('de'),
    props('xx'),
  ]) {
    await expect(PrintPage(p)).rejects.toThrow()
    expect(await generateMetadata(p)).toEqual({})
  }
})

it('M4-T03 · links approval to the standalone artwork and keeps preview and print on one file', async () => {
  const art = (await readFile('public/brand/sealife/tide-window.svg', 'utf8')).replace(
    /\r\n/g,
    '\n',
  )
  expect(createHash('sha256').update(art).digest('hex')).toBe(artRevision)
  expect(art).not.toMatch(/<script|<image|<foreignObject|<text|href="(?!#)|url\((?!#)/i)
  expect(art).toContain('viewBox="0 0 900 1080"')
})

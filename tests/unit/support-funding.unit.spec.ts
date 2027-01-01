import { afterEach, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { fundingProgress, readFunding, currentFunding } from '@/support/funding'
import SupportPage from '@/app/(frontend)/[site]/[locale]/support/page'

vi.mock('next/server', () => ({ connection: async () => {} }))
vi.mock('@/site/legalReadiness', () => ({
  legalReadiness: () => ({ revision: '1'.repeat(64), problems: [] }),
}))
afterEach(() => vi.unstubAllEnvs())
const revision = '1'.repeat(64)
const today = '2027-01-01'
const row = {
  purpose: 'hosting',
  currency: 'EUR',
  targetMinor: 10000,
  receivedMinor: 9999,
} as const
const input = {
  operatorApproved: true,
  revision,
  asOf: '2026-01-01',
  validThrough: '2099-12-31',
  goals: [
    row,
    { purpose: 'editorial', currency: 'RUB', targetMinor: 700, receivedMinor: 713 },
    { purpose: 'education', currency: 'USD', targetMinor: 9900, receivedMinor: 0 },
  ],
}

it('M3-T10 · never rounds a shortfall up to a completed campaign or treats surplus as a larger target', () => {
  expect(fundingProgress(row, 'ru')).toMatchObject({ percent: 99, capped: 9999, excess: null })
  expect(fundingProgress({ ...row, receivedMinor: 10000 }, 'en')).toMatchObject({
    percent: 100,
    capped: 10000,
    excess: null,
  })
  expect(fundingProgress({ ...row, receivedMinor: 10001 }, 'en').excess).toMatch(/EUR\s0\.01/)
  expect(fundingProgress({ ...row, receivedMinor: 0 }, 'en').percent).toBe(0)
  expect(
    fundingProgress({ ...row, receivedMinor: 999999999998, targetMinor: 999999999999 }, 'ru')
      .percent,
  ).toBe(99)
})

it('M3-T10 · rejects duplicate uses, stale approvals, foreign fields, float money and private data', () => {
  expect(readFunding(JSON.stringify(input), revision, today)).toEqual(input)
  for (const patch of [
    { operatorApproved: false },
    { revision: '2'.repeat(64) },
    { asOf: '2027-01-02' },
    { asOf: '2026-02-29' },
    { validThrough: '2026-12-31' },
    { goals: [] },
    { goals: [row, row] },
    { donor: 'forbidden' },
    ...[
      { purpose: 'other' },
      { currency: 'BTC' },
      { receivedMinor: 1.75 },
      { receivedMinor: -1 },
      { targetMinor: 0 },
      { targetMinor: 1e13 },
      { email: 'hidden' },
      { description: 'free text' },
    ].map((field) => ({ goals: [{ ...row, ...field }] })),
  ])
    expect(readFunding(JSON.stringify({ ...input, ...patch }), revision, today)).toBeNull()
  expect(readFunding(JSON.stringify(input), null, today)).toBeNull()
  expect(readFunding('{', revision, today)).toBeNull()
  expect(readFunding('x'.repeat(4097), revision, today)).toBeNull()
})

it('M3-T10 · bilingual native progress includes the real amount, net basis and date only on the approved page', async () => {
  vi.stubEnv('SUPPORT_GOALS_JSON', JSON.stringify(input))
  vi.stubEnv('SUPPORT_RU_JSON', '')
  vi.stubEnv('SUPPORT_EN_JSON', '')
  const render = async (locale: string) =>
    renderToStaticMarkup(
      await SupportPage({ params: Promise.resolve({ locale, site: 'sealife' }) }),
    )
  await expect(render('en')).rejects.toThrow()
  vi.stubEnv(
    'SUPPORT_EN_JSON',
    JSON.stringify({
      revision,
      operatorApproved: true,
      checkedOn: input.asOf,
      validThrough: input.validThrough,
      providers: [{ provider: 'kofi', account: 'fixture-editor' }],
    }),
  )
  for (const lang of ['ru', 'en']) {
    const html = await render(lang)
    expect(html.match(/<progress/g)).toHaveLength(3)
    expect(html).toContain('aria-labelledby="goal-hosting"')
    expect(html).toContain('aria-describedby="goal-hosting-total"')
    expect(html).toContain('max="700" value="700"')
    expect(html).toContain('99%')
    expect(html).toContain('0%')
    expect(html).toMatch(/7[,.]13/)
    expect(html).toMatch(/0[,.]13/)
    expect(html).toContain('2026-01-01')
    expect(html).toContain(lang === 'ru' ? 'после комиссий и возвратов' : 'after fees and refunds')
    expect(html).toContain(lang === 'ru' ? 'Цель достигнута' : 'Goal reached')
  }
  vi.stubEnv('SUPPORT_GOALS_JSON', '')
  expect(currentFunding()).toBeNull()
  expect(await render('en')).not.toContain('<progress')
})

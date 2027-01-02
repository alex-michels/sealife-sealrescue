import { afterEach, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { projectSupport, supportLinks } from '@/support/channels'
import SupportPage from '@/app/(frontend)/[site]/[locale]/support/page'

vi.mock('next/server', () => ({ connection: async () => {} }))
vi.mock('@/site/legalReadiness', () => ({
  legalReadiness: () => ({ revision: '1'.repeat(64), problems: [] }),
}))
afterEach(() => vi.unstubAllEnvs())

const revision = '1'.repeat(64)
const providers = ['buymeacoffee', 'patreon', 'kofi'].map((provider) => ({
  provider,
  account: 'fixture-editor',
}))
const cfg = {
  revision,
  operatorApproved: true,
  checkedOn: '2026-01-01',
  validThrough: '2099-12-31',
  providers,
}

it('M3-T09 · an approved list in one locale survives a rejected list in the other', async () => {
  vi.stubEnv('SUPPORT_EN_JSON', JSON.stringify(cfg))
  vi.stubEnv('SUPPORT_RU_JSON', 'not-json')
  const current = projectSupport()
  expect(current.enabled).toBe(true)
  expect(current.ru).toEqual([])
  expect(current.en.map((o) => o.href)).toEqual([
    'https://buymeacoffee.com/fixture-editor',
    'https://www.patreon.com/fixture-editor',
    'https://ko-fi.com/fixture-editor',
  ])
  const render = async (locale: string) =>
    renderToStaticMarkup(
      await SupportPage({ params: Promise.resolve({ locale, site: 'sealife' }) }),
    )
  const markup = await render('en')
  expect(markup).toContain('subscription may renew automatically')
  expect(markup).toContain('Check the amount and frequency')
  expect(markup).toContain('href="/en/terms"')
  expect(markup.match(/noreferrer/g)).toHaveLength(3)
  expect(markup).not.toMatch(/<(?:iframe|input|img|script|form)\b/i)
  const other = await render('ru')
  expect(other).toContain('href="/en/support"')
  expect(other).not.toContain('Patreon')
})

it('M3-T09 · shows the actual public destination, including long names, and hides a lapsed approval', async () => {
  const handles = ['coastal-coffee', 'patron_profile', 's'.repeat(64)]
  const list = {
    ...cfg,
    providers: providers.map((p, i) => ({ ...p, account: handles[i] })),
  }
  vi.stubEnv('SUPPORT_EN_JSON', JSON.stringify(list))
  vi.stubEnv('SUPPORT_RU_JSON', '')
  const render = async () =>
    renderToStaticMarkup(
      await SupportPage({ params: Promise.resolve({ locale: 'en', site: 'sealife' }) }),
    )
  const markup = await render()
  const destinations = Array.from(
    markup.matchAll(/<a [^>]*href="https:\/\/([^"]+)"[^>]*>(.*?)<\/a>/gs),
  )
  expect(destinations.map((m) => m[1])).toEqual([
    'buymeacoffee.com/' + handles[0],
    'www.patreon.com/' + handles[1],
    'ko-fi.com/' + handles[2],
  ])
  for (const [, destination, label] of destinations) {
    expect(label).toContain('>' + destination + '</bdi>')
  }
  vi.stubEnv('SUPPORT_EN_JSON', JSON.stringify({ ...list, validThrough: '2026-01-02' }))
  expect(projectSupport().enabled).toBe(false)
  await expect(render()).rejects.toThrow()
})

it('M3-T09 · rejects arbitrary destinations, redirects and ambiguous changes to an approved profile', () => {
  const today = '2027-01-01'
  for (const invalid of [
    [...providers, providers[0]],
    [{ provider: 'patreon', account: 'me?redirect=other' }],
    [{ provider: 'kofi', account: '../creator' }],
    [{ provider: 'buymeacoffee', account: 'user', token: 'not-allowed' }],
    [{ provider: 'kofi', account: 'user%2fother' }],
    [{ provider: 'boosty', account: 'fixture-editor' }],
    [{ provider: 'other', account: 'https://untrusted.test' }],
  ]) {
    expect(
      supportLinks('en', JSON.stringify({ ...cfg, providers: invalid }), revision, today),
    ).toEqual([])
  }
  expect(supportLinks('en', JSON.stringify(cfg), null, today)).toEqual([])
  expect(supportLinks('en', JSON.stringify(cfg), revision, '2100-01-01')).toEqual([])
})

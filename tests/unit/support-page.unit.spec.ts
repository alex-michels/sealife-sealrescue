import { expect, it, vi, afterEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import SupportPage, { generateMetadata } from '@/app/(frontend)/[site]/[locale]/support/page'

vi.mock('next/server', () => ({ connection: async () => {} }))
vi.mock('@/site/legalReadiness', () => ({
  legalReadiness: () => ({ revision: '1'.repeat(64), problems: [] }),
}))
afterEach(() => vi.unstubAllEnvs())

const props = (locale: string, site = 'sealife') => ({ params: Promise.resolve({ site, locale }) })

it('M3-T08 · displays a reviewed link with local terms and no embedded provider or public input', async () => {
  vi.stubEnv(
    'SUPPORT_RU_JSON',
    JSON.stringify({
      revision: '1'.repeat(64),
      operatorApproved: true,
      checkedOn: '2026-01-01',
      validThrough: '2099-12-31',
      providers: [
        { provider: 'boosty', account: 'fixture-editor' },
        { provider: 'vk', community: '123456789' },
        { provider: 'stars', bot: 'fixture_test_bot' },
        { provider: 'yookassa', invoice: 'fixture-invoice', reusable: true },
      ],
    }),
  )
  vi.stubEnv('SUPPORT_EN_JSON', '')
  const markup = renderToStaticMarkup(await SupportPage(props('ru')))
  expect(markup).toContain('href="/ru/terms"')
  expect(markup).toContain('href="/ru/privacy"')
  expect(markup).toContain('href="/ru/legal-notice"')
  expect(markup).toContain('href="https://boosty.to/fixture-editor"')
  expect(markup).toContain('href="https://vk.com/club123456789"')
  expect(markup).toContain('href="https://t.me/fixture_test_bot?start=support"')
  expect(markup).toContain('href="https://yookassa.ru/my/i/fixture-invoice"')
  expect(markup).toContain('по подписке может продлеваться автоматически')
  expect(markup).toContain('Для совершеннолетних')
  expect(markup).toContain('платную реакцию Stars')
  expect(markup).toContain('видимость своего имени')
  expect(markup).toContain('Многоразовая ссылка на счёт')
  expect(markup.match(/noreferrer noopener nofollow/g)).toHaveLength(4)
  expect(markup.match(/referrerpolicy="no-referrer"/gi)).toHaveLength(4)
  expect(markup).not.toMatch(/<(?:form|iframe|input|script|img)\b/i)
  const english = renderToStaticMarkup(await SupportPage(props('en')))
  expect(english).toContain('href="/ru/support"')
  expect(english).not.toMatch(/boosty\.to|vk\.com|t\.me\/|yookassa\.ru/)
  expect((await generateMetadata(props('ru'))).robots).toEqual({ index: false, follow: false })
  expect(await generateMetadata(props('ru', 'sealrescue'))).toEqual({})
  await expect(SupportPage(props('ru', 'sealrescue'))).rejects.toThrow()
  await expect(SupportPage(props('de'))).rejects.toThrow()
})

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { locales, type Locale } from '@/i18n/config'
import {
  registrationMessage,
  registrationScreen,
  registrationTextVersion,
} from '@/i18n/registration'
import { legalNav } from '@/site/legal'

for (const locale of locales) {
  it(`ACC-T11 · ${locale} keeps optional news separate and links both local documents`, () => {
    const view = registrationScreen(locale)
    expect(view.anonymous).toContain(locale === 'ru' ? 'без аккаунта' : 'without an account')
    expect(view.terms).toMatchObject({ required: true, checked: false })
    expect(view.age).toMatchObject({ required: true, checked: false })
    expect(view.age.label).toContain('16')
    expect(view.newsletter).toMatchObject({
      required: false,
      checked: false,
      method: 'double-opt-in',
    })
    expect(view.newsletter.label).toMatch(/unsubscri|Отписаться/)
    const [, terms, , privacy] = view.terms.label
    const routes = legalNav[locale].map(({ slug }) => '/' + locale + '/' + slug)
    expect([terms.href, privacy.href]).toEqual([`/${locale}/terms`, `/${locale}/privacy`])
    expect(routes).toEqual(expect.arrayContaining([terms.href, privacy.href]))
  })

  it(`ACC-T11 · ${locale} address verification cannot double as newsletter consent`, () => {
    const account = registrationMessage(locale, 'account', 15)
    const optIn = registrationMessage(locale, 'subscription', 30)
    expect(account.body).toMatch(/адрес ваш|address is yours/)
    expect(account.action).not.toEqual(optIn.action)
    expect(JSON.stringify(account)).not.toMatch(/newsletter|subscrib|подпис/i)
    expect(optIn.action).toMatch(/Subscribe|Подписаться/)
    expect(optIn.body).toMatch(/unsubscribe|Отписаться/)
    expect(account.expiry).toContain('15')
    expect(optIn.expiry).toContain('30')
    for (const msg of [account, optIn]) {
      expect(msg.expiry).toMatch(/once|один раз/)
      expect(msg.ignore).toMatch(/ignore|проигнорируйте/)
      expect(msg.textVersion).toBe(registrationScreen(locale).textVersion)
    }
  })
}

it.each([
  [1, 'минуту'],
  [2, 'минуты'],
  [5, 'минут'],
  [11, 'минут'],
  [12, 'минут'],
  [21, 'минуту'],
  [24, 'минуты'],
  [111, 'минут'],
] as const)('ACC-T11 · indicates the actual lifetime of %i minute(s)', (n, ru) => {
  expect(registrationMessage('ru', 'account', n).expiry).toContain(`${n} ${ru}.`)
  expect(registrationMessage('en', 'account', n).expiry).toContain(
    `${n} ${n === 1 ? 'minute' : 'minutes'}.`,
  )
})

it('ACC-T11 · rejects ambiguous lifetimes, unknown message types and legal-only locales', () => {
  for (const n of [0, -2, 1.5, Number.NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])
    expect(() => registrationMessage('en', 'account', n)).toThrow(RangeError)
  expect(() => registrationScreen('de' as Locale)).toThrow(RangeError)
  expect(() => registrationMessage('de' as Locale, 'account', 2)).toThrow(RangeError)
  expect(() => registrationMessage('en', 'unexpected' as 'account', 2)).toThrow(RangeError)
})

it('ACC-T11 · the copy log reproduces the exact current revision without personal data', () => {
  const logged = readFileSync(`docs/registration/${registrationTextVersion}.md`, 'utf8')
  const preview = execFileSync(
    process.execPath,
    ['--import', 'tsx', 'scripts/registration-copy.mts'],
    {
      encoding: 'utf8',
      timeout: 15_000,
    },
  )
  expect(preview.trimEnd()).toBe(logged.replaceAll('\r\n', '\n').trimEnd())
  expect(preview).not.toMatch(/@|https?:|<input|<form|☑|[?&]token=/i)
  const records = [...preview.matchAll(/^{.*}$/gm)].map(([line]) => JSON.parse(line) as unknown)
  expect(records).toEqual(
    ['en', 'ru'].map((locale) => ({
      locale,
      textVersion: registrationTextVersion,
      method: 'double-opt-in',
    })),
  )
}, 20_000)

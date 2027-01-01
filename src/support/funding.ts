import { z } from 'zod'
import type { Locale } from '../i18n/config'
import { legalReadiness } from '../site/legalReadiness'

// Store and compare minor units. No exchange rate, user identifier or unstructured text.
const amount = z.number().int().nonnegative().max(999_999_999_999)
const record = z.strictObject({
  purpose: z.enum(['hosting', 'editorial', 'education']),
  currency: z.enum(['EUR', 'USD', 'RUB']),
  targetMinor: amount.positive(),
  receivedMinor: amount,
})
const report = z.strictObject({
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  asOf: z.iso.date(),
  validThrough: z.iso.date(),
  operatorApproved: z.literal(true),
  goals: z.array(record).min(1).max(3),
})

type RecordRow = z.infer<typeof record>
export type FundingReport = z.infer<typeof report>
export function readFunding(
  config: unknown,
  revision: string | null,
  today: string,
): FundingReport | null {
  if (!revision || typeof config !== 'string' || !config || config.length > 4096) return null
  try {
    const input = report.parse(JSON.parse(config))
    if (input.revision !== revision || input.asOf > today || input.validThrough < today) return null
    if (new Set(input.goals.map((goal) => goal.purpose)).size !== input.goals.length) return null
    return input
  } catch {
    return null
  }
}

export function currentFunding() {
  if (!process.env.SUPPORT_GOALS_JSON) return null
  return readFunding(
    process.env.SUPPORT_GOALS_JSON,
    legalReadiness().revision,
    new Date().toISOString().slice(0, 10),
  )
}

export function fundingProgress(row: RecordRow, locale: Locale) {
  const { receivedMinor, targetMinor, currency } = row
  const money = new Intl.NumberFormat(locale === 'ru' ? 'ru-RU' : 'en-US', {
    style: 'currency',
    currency,
    currencyDisplay: 'code',
  })
  const capped = Math.min(receivedMinor, targetMinor)
  return {
    received: money.format(receivedMinor / 100),
    target: money.format(targetMinor / 100),
    excess: receivedMinor > targetMinor ? money.format((receivedMinor - targetMinor) / 100) : null,
    capped,
    percent: Math.floor((capped * 100) / targetMinor),
  }
}

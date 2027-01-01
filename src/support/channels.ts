import { z } from 'zod'
import type { Locale } from '../i18n/config'
import { legalReadiness } from '../site/legalReadiness'

const russian = z.discriminatedUnion('provider', [
  z.strictObject({
    provider: z.literal('boosty'),
    account: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{1,63}$/),
  }),
  z.strictObject({ provider: z.literal('vk'), community: z.string().regex(/^[1-9]\d{0,14}$/) }),
  z.strictObject({
    provider: z.literal('stars'),
    bot: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{1,28}bot$/i),
  }),
  z.strictObject({
    provider: z.literal('yookassa'),
    invoice: z.string().regex(/^[a-zA-Z0-9_-]{8,128}$/),
    reusable: z.literal(true),
  }),
])

export type SupportLink = {
  name: string
  href: string
  kind: 'profile' | 'membership' | 'bot' | 'payment'
}
function russianLink(d: z.infer<typeof russian>): SupportLink {
  switch (d.provider) {
    case 'boosty':
      return { name: 'Boosty', href: 'https://boosty.to/' + d.account, kind: 'profile' }
    case 'vk':
      return { name: 'VK Donut', href: 'https://vk.com/club' + d.community, kind: 'membership' }
    case 'stars':
      return {
        name: 'Telegram Stars',
        href: 'https://t.me/' + d.bot + '?start=support',
        kind: 'bot',
      }
    case 'yookassa':
      return { name: 'ЮKassa', href: 'https://yookassa.ru/my/i/' + d.invoice, kind: 'payment' }
  }
}

const international = z.strictObject({
  provider: z.enum(['buymeacoffee', 'kofi', 'patreon']),
  // A single reviewed public creator slug. The canonical host and path come from code.
  account: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{1,63}$/),
})

function englishLink(entry: z.infer<typeof international>): SupportLink {
  switch (entry.provider) {
    case 'buymeacoffee':
      return {
        name: 'Buy Me a Coffee',
        href: 'https://buymeacoffee.com/' + entry.account,
        kind: 'profile',
      }
    case 'kofi':
      return { name: 'Ko-fi', href: 'https://ko-fi.com/' + entry.account, kind: 'profile' }
    case 'patreon':
      return {
        name: 'Patreon',
        href: 'https://www.patreon.com/' + entry.account,
        kind: 'membership',
      }
  }
}

const checklist = z.strictObject({
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  checkedOn: z.iso.date(),
  validThrough: z.iso.date(),
  operatorApproved: z.literal(true),
  providers: z.array(z.unknown()).min(1).max(4),
})

/** All channels in one locale fail closed. No URL, HTML, token or API key supplied by a visitor. */
export function supportLinks(
  locale: Locale,
  config: unknown,
  revision: string | null,
  today: string,
): SupportLink[] {
  if (!revision || typeof config !== 'string' || !config || config.length > 4096) return []
  try {
    const approval = checklist.parse(JSON.parse(config))
    if (
      approval.revision !== revision ||
      approval.checkedOn > today ||
      approval.validThrough < today
    )
      return []
    const links = approval.providers.map((entry) =>
      locale === 'ru' ? russianLink(russian.parse(entry)) : englishLink(international.parse(entry)),
    )
    return new Set(links.map((item) => item.name)).size === links.length ? links : []
  } catch {
    return []
  }
}

export function projectSupport() {
  const revision =
    process.env.SUPPORT_RU_JSON || process.env.SUPPORT_EN_JSON ? legalReadiness().revision : null
  const today = new Date().toISOString().slice(0, 10)
  const ru = supportLinks('ru', process.env.SUPPORT_RU_JSON, revision, today)
  const en = supportLinks('en', process.env.SUPPORT_EN_JSON, revision, today)
  return { ru, en, enabled: ru.length + en.length > 0 }
}

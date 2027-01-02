import { currentFunding } from '@/support/funding'
import { FundingGoals } from '@/app/(frontend)/_components/content/FundingGoals'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { PageShell } from '@/app/(frontend)/_components/content/PageShell'
import { isLocale } from '@/i18n/config'
import { buildAlternates } from '@/i18n/alternates'
import { sites } from '@/site/config'
import { projectSupport } from '@/support/channels'

const copy = {
  ru: {
    title: 'Поддержать проект',
    intro:
      'Поддержка добровольная. Средства получает оператор медиа. Эти средства не поступают в центры спасения.',
    terms: 'Условия',
    privacy: 'Конфиденциальность',
    operator: 'Реквизиты оператора',
    profile: 'Страница автора. Проверьте сумму и периодичность выбранного способа.',
    membership: 'Страница сообщества. Поддержка по подписке может продлеваться автоматически.',
    bot: 'Откроется бот Telegram. Перед оплатой проверьте условия и стоимость в звёздах в Telegram.',
    payment: 'Платёжная страница. Проверьте получателя, назначение и сумму перед оплатой.',
    leaving:
      'Вы перейдёте на внешний сервис со своими условиями обработки данных. Этот сайт не принимает данные карты и не запрашивает ваш email.',
    unavailable: 'На русском сейчас нет доступных способов поддержки.',
    other: 'Способы поддержки на английском',
  },
  en: {
    title: 'Support the project',
    intro:
      'Support is voluntary and goes to the media project’s operator. These funds do not go to rescue centers.',
    terms: 'Terms',
    privacy: 'Privacy',
    operator: 'Operator details',
    profile: 'Confirm the creator’s name on the page. Check the amount and frequency you select.',
    membership: 'Confirm the creator and membership terms. A subscription may renew automatically.',
    bot: 'Opens the Telegram bot. Check the terms and cost in Stars inside Telegram.',
    payment: 'Payment page. Confirm the recipient, purpose and amount before paying.',
    leaving:
      'You will leave this site. Each provider has its own privacy terms. We do not request your email or process card details here.',
    unavailable: 'There are currently no support options in English.',
    other: 'Support options in Russian',
  },
}

type Props = { params: Promise<{ site: string; locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site, locale } = await params
  if (site !== 'sealife' || !isLocale(locale) || !projectSupport().enabled) return {}
  return {
    title: copy[locale].title,
    robots: { index: false, follow: false },
    alternates: buildAlternates('/support', locale, sites[site]),
  }
}

export default async function SupportPage({ params }: Props) {
  await connection()
  const { site, locale } = await params
  if (site !== 'sealife' || !isLocale(locale)) notFound()
  const settings = projectSupport()
  if (!settings.enabled) notFound()
  const labels = copy[locale]
  const channels = settings[locale]
  const link = 'inline-flex min-h-8 items-center text-link underline underline-offset-2'
  return (
    <PageShell narrow locale={locale} title={labels.title} intro={labels.intro}>
      <nav className="my-4 flex flex-wrap gap-4" aria-label={labels.title}>
        <Link href={`/${locale}/terms`} className={link}>
          {labels.terms}
        </Link>
        <Link href={`/${locale}/privacy`} className={link}>
          {labels.privacy}
        </Link>
        <Link href={`/${locale}/legal-notice`} className={link}>
          {labels.operator}
        </Link>
      </nav>
      <FundingGoals locale={locale} report={currentFunding()} />
      {channels.length ? (
        <>
          <p className="text-sm text-muted">{labels.leaving}</p>
          <ul className="mt-5 grid gap-3">
            {channels.map((channel) => (
              <li
                key={channel.name}
                className="min-w-0 rounded-card border border-border bg-surface p-5"
              >
                <a
                  href={channel.href}
                  className={`${link} max-w-full`}
                  referrerPolicy="no-referrer"
                  rel="noreferrer noopener nofollow"
                >
                  <span className="min-w-0">
                    {channel.name}
                    {locale === 'en' && (
                      <bdi dir="ltr" className="block text-sm [overflow-wrap:anywhere]">
                        {channel.href.slice('https://'.length)}
                      </bdi>
                    )}
                  </span>
                  <span aria-hidden="true" className="ms-2">
                    ↗
                  </span>
                </a>
                <p>{labels[channel.kind]}</p>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p>{labels.unavailable}</p>
          <Link href={locale === 'en' ? '/ru/support' : '/en/support'} className={link}>
            {labels.other}
          </Link>
        </>
      )}
    </PageShell>
  )
}

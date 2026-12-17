import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { AiBadge } from '@/app/(frontend)/_components/content/AiBadge'
import { PageShell } from '@/app/(frontend)/_components/content/PageShell'
import { SealBureau } from '@/app/(frontend)/_components/generators/SealBureau'
import { dayNumberUTC } from '@/content/factOfDay'
import { buildAlternates } from '@/i18n/alternates'
import { isLocale } from '@/i18n/config'
import { sites } from '@/site/config'
import { socialMetadata } from '@/site/social'

const copy = {
  en: {
    title: 'Seal Bureau',
    description: 'Meet your seal for the day, read a silly horoscope or say it in Seal.',
    templates: 'The jokes are written in advance. The translator swaps words on your device.',
    offline: 'Turn on JavaScript to change your picks, translate a phrase or share a result.',
  },
  ru: {
    title: 'Тюль-бюро',
    description:
      'Узнай, какой ты сегодня тюлень, загляни в шуточный гороскоп или переведи фразу на тюлений язык.',
    templates: 'Шутки написаны заранее. Переводчик заменяет слова на твоём устройстве.',
    offline: 'Включи JavaScript, чтобы менять варианты, переводить фразы и делиться результатом.',
  },
}

type Props = { params: Promise<{ site: string; locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site, locale } = await params
  if (site !== 'sealife' || !isLocale(locale)) return {}
  const { title, description } = copy[locale]
  const path = '/generators'
  return {
    title,
    description,
    alternates: buildAlternates(path, locale, sites[site]),
    ...socialMetadata({ site, locale, title, description, path }),
  }
}

export default async function GeneratorsPage({ params }: Props) {
  const { site, locale } = await params
  if (site !== 'sealife' || !isLocale(locale)) notFound()

  // Use the UTC day of this request, not the date when the production build ran.
  await connection()
  const labels = copy[locale]
  return (
    <div className="wrap-anywhere">
      <PageShell locale={locale} title={labels.title} intro={labels.description}>
        <noscript>
          <p className="mt-4 rounded-card bg-surface-info p-4">{labels.offline}</p>
        </noscript>
        <SealBureau locale={locale} day={dayNumberUTC()} />
        <p className="mt-6 text-sm">{labels.templates}</p>
        <AiBadge locale={locale} provenance={{ aiAssisted: true, aiTranslated: locale === 'ru' }} />
      </PageShell>
    </div>
  )
}

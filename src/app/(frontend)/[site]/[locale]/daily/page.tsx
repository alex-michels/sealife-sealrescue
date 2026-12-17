import type { Metadata } from 'next'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { isLocale } from '@/i18n/config'
import { t } from '@/i18n/ui'
import { buildAlternates } from '@/i18n/alternates'
import { sites } from '@/site/config'
import { socialMetadata } from '@/site/social'
import { dailyCopy } from '@/daily/copy'
import { PageShell } from '@/app/(frontend)/_components/content/PageShell'
import { DailySealCard } from '@/app/(frontend)/_components/content/DailySealCard'
import type { RouteParams, SearchParams } from '@/app/(frontend)/_components/sections/section'

export async function generateMetadata({ params }: { params: RouteParams }): Promise<Metadata> {
  const { site, locale } = await params
  if (site !== 'sealife' || !isLocale(locale)) return {}
  const { title, intro } = dailyCopy[locale]
  return {
    title,
    description: intro,
    alternates: buildAlternates('/daily', locale, sites[site]),
    ...socialMetadata({ site, locale, title, description: intro, path: '/' + locale + '/daily' }),
  }
}

export default async function DailyPage({
  params,
  searchParams,
}: {
  params: RouteParams
  searchParams: SearchParams
}) {
  const { site, locale } = await params
  if (site !== 'sealife' || !isLocale(locale)) notFound()
  const { title, intro } = dailyCopy[locale]
  return (
    <PageShell locale={locale} title={title} intro={intro} narrow>
      <Suspense
        fallback={
          <p className="mt-8 rounded-card bg-surface-info p-5" role="status">
            {t(locale, 'loading')}
          </p>
        }
      >
        <DailySealCard locale={locale} query={await searchParams} />
      </Suspense>
    </PageShell>
  )
}

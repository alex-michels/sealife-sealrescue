import { notFound } from 'next/navigation'
import { ReportForm } from '@/app/(frontend)/_components/rescue/ReportForm'
import { SectionShell } from '@/app/(frontend)/_components/sections/SectionShell'
import type { RouteParams } from '@/app/(frontend)/_components/sections/section'
import { isLocale } from '@/i18n/config'
import { reportCopy } from '@/i18n/report'
import { reportChallenge } from '@/report/turnstile'
import { buildAlternates } from '@/i18n/alternates'
import { sites } from '@/site/config'

export async function generateMetadata({ params }: { params: RouteParams }) {
  const { site, locale } = await params
  if (site !== 'sealife' || !isLocale(locale)) return {}
  return {
    title: reportCopy[locale].heading,
    alternates: buildAlternates('/feedback', locale, sites.sealife),
    robots: { index: false, follow: true },
  }
}

export default async function FeedbackPage({ params }: { params: RouteParams }) {
  const { site, locale } = await params
  if (site !== 'sealife' || !isLocale(locale)) notFound()
  return (
    <SectionShell
      locale={locale}
      title={reportCopy[locale].heading}
      intro={reportCopy[locale].intro}
      narrow
    >
      <ReportForm locale={locale} site={site} review challenge={reportChallenge()} />
    </SectionShell>
  )
}

import { consentLogNotice } from '@/site/consentLogNotice'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { isRouteLocale, type RouteLocale } from '@/i18n/config'
import { isSite, sites } from '@/site/config'
import { buildLegalAlternates } from '@/i18n/alternates'
import { legalDocs } from '@/site/legal'
import { reactionStorage } from '@/site/reactionStorage'
import { LegalArticle } from '@/app/(frontend)/_components/legal/LegalArticle'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ site: string; locale: string }>
}): Promise<Metadata> {
  const { site, locale } = await params
  if (!isSite(site) || !isRouteLocale(locale)) return {}
  return {
    title: legalDocs.privacy[locale as RouteLocale].title,
    alternates: buildLegalAlternates('/privacy', locale as RouteLocale, sites[site]),
  }
}

export default async function PrivacyPage({
  params,
}: {
  params: Promise<{ site: string; locale: string }>
}) {
  const { site, locale } = await params
  if (!isSite(site) || !isRouteLocale(locale)) notFound()
  const privacy = legalDocs.privacy[locale]
  const doc =
    site === 'sealife'
      ? {
          ...privacy,
          updated: '2026-12-16',
          sections: [...privacy.sections, reactionStorage[locale]],
        }
      : privacy
  return (
    <LegalArticle
      doc={{ ...doc, updated: '2027-01-01', sections: [...doc.sections, consentLogNotice[locale]] }}
      lang={locale}
    />
  )
}

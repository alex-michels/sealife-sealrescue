import { connection } from 'next/server'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import type { Metadata } from 'next'
import { PageShell } from '@/app/(frontend)/_components/content/PageShell'
import { isLocale } from '@/i18n/config'
import { buildAlternates } from '@/i18n/alternates'
import { isSite, sites } from '@/site/config'
import { searchEnabled } from '@/search/client'
import { SearchForm } from './SearchForm'

type Props = { params: Promise<{ site: string; locale: string }> }
const heading = { ru: 'Поиск по сайту', en: 'Search this site' }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site, locale } = await params
  if (!isSite(site) || !isLocale(locale) || !searchEnabled()) return {}
  return {
    title: heading[locale],
    robots: { index: false, follow: true },
    alternates: buildAlternates('/search', locale, sites[site]),
  }
}

export default async function SearchPage({ params }: Props) {
  await connection()
  const { site, locale } = await params
  if (!isSite(site) || !isLocale(locale) || !searchEnabled()) notFound()
  return (
    <PageShell narrow locale={locale} title={heading[locale]}>
      {site === 'sealrescue' && (
        <div className="mt-5 flex flex-wrap gap-5">
          <Link
            href={`/${locale}/what-to-do`}
            className="inline-flex min-h-11 items-center font-semibold text-critical underline"
          >
            {locale === 'ru' ? 'Нашли тюленя? Что делать' : 'Found a seal? What to do'}
          </Link>
          <Link
            href={`/${locale}/rescue-centers`}
            className="inline-flex min-h-11 items-center text-link underline"
          >
            {locale === 'ru' ? 'Открыть справочник центров' : 'Open the center directory'}
          </Link>
        </div>
      )}
      <SearchForm key={site + locale} locale={locale} site={site} />
      <noscript>
        {locale === 'ru'
          ? 'Для поиска нужен JavaScript. Можно открыть разделы из меню.'
          : 'Search requires JavaScript. You can still browse the sections in the menu.'}
      </noscript>
    </PageShell>
  )
}

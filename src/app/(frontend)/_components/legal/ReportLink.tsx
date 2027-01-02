import Link from 'next/link'
import { chromeLocale, type RouteLocale } from '@/i18n/config'
import { reportCopy } from '@/i18n/report'
import type { SiteId } from '@/site/config'

export function ReportLink({ lang, site }: { lang: RouteLocale; site: SiteId }) {
  const locale = chromeLocale(lang)
  const href = '/' + locale + (site === 'sealife' ? '/feedback' : '/report?review=1')
  return (
    <aside lang={locale} className="mx-auto max-w-3xl px-5 pt-6">
      <Link
        href={href}
        className="inline-flex min-h-6 items-center text-link underline underline-offset-2"
      >
        {reportCopy[locale].heading}
      </Link>
    </aside>
  )
}

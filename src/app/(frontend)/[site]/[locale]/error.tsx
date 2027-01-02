'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { locales, fallbackLocale, type Locale } from '@/i18n/config'
import { isSite, defaultSite, type SiteId } from '@/site/config'
import { t } from '@/i18n/ui'
import { buttonClasses } from '@/app/(frontend)/_components/ui/Button'
import { ErrorBlock } from '@/app/(frontend)/_components/ui/ErrorBlock'

/**
 * Error-граница раздела (M0-T19 / DESIGN_BRIEF §4c/§8): ошибка текстом + «обновить».
 * Тон микрокопии зависит от сайта (data-site на <html>), язык — из пути.
 */
export default function LocaleError({
  error,
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  useEffect(() => {
    // Без PII в логах (CLAUDE.md): только сообщение/digest.
    console.error('Section error:', error.message, error.digest)
  }, [error])

  const seg = (usePathname() || '/').split('/')[1]
  const locale: Locale = (locales as readonly string[]).includes(seg)
    ? (seg as Locale)
    : fallbackLocale
  const siteAttr =
    typeof document !== 'undefined' ? document.documentElement.dataset.site : undefined
  const site: SiteId = siteAttr && isSite(siteAttr) ? siteAttr : defaultSite

  return (
    <div lang={locale} className="mx-auto max-w-3xl px-5 py-16">
      <ErrorBlock
        site={site}
        locale={locale}
        action={
          <button type="button" onClick={() => retry()} className={buttonClasses('primary', 'md')}>
            {t(locale, 'retry')}
          </button>
        }
      />
    </div>
  )
}

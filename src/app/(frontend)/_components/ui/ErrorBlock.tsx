import type { ReactNode } from 'react'
import type { Locale } from '@/i18n/config'
import type { SiteId } from '@/site/config'
import { t } from '@/i18n/ui'

/**
 * Единый дизайн состояния ошибки (DESIGN_BRIEF §4c/§8): ошибка ТЕКСТОМ + действие.
 */
export function ErrorBlock({
  site,
  locale,
  action,
}: {
  site: SiteId
  locale: Locale
  action: ReactNode
}) {
  return (
    <div role="alert" className="rounded-card border border-border bg-surface p-8 text-center">
      <p className="text-xl text-text">
        {t(locale, site === 'sealife' ? 'errorLife' : 'errorRescue')}
      </p>
      <div className="mt-4 flex justify-center">{action}</div>
    </div>
  )
}

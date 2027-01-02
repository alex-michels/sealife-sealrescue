'use client'

import { useEffect, useState } from 'react'
import type { Locale } from '@/i18n/config'
import { t } from '@/i18n/ui'
import type { SiteId } from '@/site/config'
import { buttonClasses } from '../ui/Button'
import { CONSENT_EVENT, getConsent, type ConsentValue } from './consent'
import { ReactionMemorySetting, chooseReactionMemory } from './reactionMemory'
import { choiceError, decideAnalytics } from './decide'

/**
 * Управление согласием на странице cookies (M0-T11): просмотр и отзыв в любой момент
 * (GDPR — отзыв так же прост, как дача согласия). Работает на всех контент-локалях (RU/EN).
 */
export function CookieControls({
  lang,
  site,
  analyticsAvailable,
}: {
  lang: Locale
  site: SiteId
  analyticsAvailable: boolean
}) {
  const [failed, setFailed] = useState(false)
  const [value, setValue] = useState<ConsentValue | null>(null)

  useEffect(() => {
    const update = () => setValue(getConsent())
    update()
    window.addEventListener(CONSENT_EVENT, update)
    return () => window.removeEventListener(CONSENT_EVENT, update)
  }, [])

  const choose = (next: ConsentValue, all = false) => {
    setFailed(false)
    const wasGranted = getConsent() === 'granted'
    if (!analyticsAvailable && (next === 'granted' || !wasGranted)) return
    void decideAnalytics(next, all ? 'reject_all' : 'settings').then((ok) => {
      if (!ok) setFailed(true)
    })
    // Отзыв уже выданного согласия — перезагружаем, чтобы выгрузить уже загруженный Plausible.
    if (analyticsAvailable && next === 'denied' && wasGranted) window.location.reload()
  }

  const statusLabel =
    value === 'granted' ? 'cookiesGranted' : value === 'denied' ? 'cookiesDenied' : 'cookiesNone'

  return (
    <div className="mt-6 rounded-card border border-border bg-surface p-5">
      <p className="text-sm" role="status">
        {analyticsAvailable ? (
          <>
            {t(lang, 'cookiesStatusLabel')} <strong>{t(lang, statusLabel)}</strong>
          </>
        ) : (
          <>
            {t(lang, 'cookiesUnavailable')}
            {value === 'granted' && <> {t(lang, 'cookiesPreviousGrant')}</>}
          </>
        )}
      </p>
      {failed && <p role="alert">{choiceError(lang)}</p>}
      {site === 'sealife' && (
        <div className="mt-4">
          <ReactionMemorySetting locale={lang} settings />
        </div>
      )}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={() => choose('granted')}
          disabled={!analyticsAvailable || value === 'granted'}
          className={buttonClasses('primary', 'md')}
        >
          {t(lang, 'cookiesEnable')}
        </button>
        <button
          type="button"
          onClick={() => choose('denied')}
          disabled={value === 'denied' || (!analyticsAvailable && value !== 'granted')}
          className={buttonClasses('ghost', 'md')}
        >
          {t(lang, 'cookiesDisable')}
        </button>
        {site === 'sealife' && (
          <button
            type="button"
            className={buttonClasses('primary', 'md')}
            onClick={() => {
              void chooseReactionMemory(false, 'reject_all')
              choose('denied', true)
            }}
          >
            {t(lang, 'cookiesRejectAll')}
          </button>
        )}
      </div>
    </div>
  )
}

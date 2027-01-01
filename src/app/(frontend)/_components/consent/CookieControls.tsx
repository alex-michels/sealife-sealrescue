'use client'

import { useEffect, useState } from 'react'
import type { Locale } from '@/i18n/config'
import type { SiteId } from '@/site/config'
import { buttonClasses } from '../ui/Button'
import { CONSENT_EVENT, getConsent, type ConsentValue } from './consent'
import { ReactionMemorySetting, chooseReactionMemory } from './reactionMemory'
import { choiceError, decideAnalytics } from './decide'

/**
 * Управление согласием на странице cookies (M0-T11): просмотр и отзыв в любой момент
 * (GDPR — отзыв так же прост, как дача согласия). Работает на всех контент-локалях (RU/EN).
 */
const LABELS: Record<
  Locale,
  Record<'status' | 'granted' | 'denied' | 'none' | 'enable' | 'disable' | 'rejectAll', string>
> = {
  ru: {
    status: 'Текущий выбор:',
    granted: 'аналитика включена',
    denied: 'аналитика отключена',
    none: 'не задан',
    enable: 'Включить аналитику',
    disable: 'Отключить аналитику',
    rejectAll: 'Отклонить всё',
  },
  en: {
    status: 'Current choice:',
    granted: 'analytics enabled',
    denied: 'analytics disabled',
    none: 'not set',
    enable: 'Enable analytics',
    disable: 'Disable analytics',
    rejectAll: 'Reject all',
  },
}

export function CookieControls({ lang, site }: { lang: Locale; site: SiteId }) {
  const [failed, setFailed] = useState(false)
  const [value, setValue] = useState<ConsentValue | null>(null)
  const L = LABELS[lang]

  useEffect(() => {
    const update = () => setValue(getConsent())
    update()
    window.addEventListener(CONSENT_EVENT, update)
    return () => window.removeEventListener(CONSENT_EVENT, update)
  }, [])

  const choose = (next: ConsentValue, all = false) => {
    setFailed(false)
    const wasGranted = getConsent() === 'granted'
    void decideAnalytics(next, all ? 'reject_all' : 'settings').then((ok) => {
      if (!ok) setFailed(true)
    })
    // Отзыв уже выданного согласия — перезагружаем, чтобы выгрузить уже загруженный Plausible.
    if (next === 'denied' && wasGranted) window.location.reload()
  }

  const statusLabel = value === 'granted' ? L.granted : value === 'denied' ? L.denied : L.none

  return (
    <div className="mt-6 rounded-card border border-border bg-surface p-5">
      <p className="text-sm">
        {L.status} <strong>{statusLabel}</strong>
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
          disabled={value === 'granted'}
          className={buttonClasses('primary', 'md')}
        >
          {L.enable}
        </button>
        <button
          type="button"
          onClick={() => choose('denied')}
          disabled={value === 'denied'}
          className={buttonClasses('ghost', 'md')}
        >
          {L.disable}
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
            {L.rejectAll}
          </button>
        )}
      </div>
    </div>
  )
}

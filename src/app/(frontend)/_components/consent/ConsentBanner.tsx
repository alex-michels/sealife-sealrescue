'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import type { Locale } from '@/i18n/config'
import { t } from '@/i18n/ui'
import { buttonClasses } from '../ui/Button'
import { CONSENT_EVENT, getConsent } from './consent'
import { choiceError, decideAnalytics } from './decide'

/**
 * Баннер согласия на аналитику (M0-T11, opt-in).
 *
 * EU/Германия (TDDDG): «Принять» и «Отклонить» — РАВНОЗНАЧНЫ (один размер, цвет,
 * уровень), оба на первом уровне, без тёмных паттернов и без cookie-wall.
 * Показывается только пока выбор не сделан; не блокирует контент.
 */
export function ConsentBanner({ locale }: { locale: Locale }) {
  // По умолчанию считаем «решено», чтобы не мелькать у тех, кто уже выбрал;
  // реальное состояние выставляем после монтирования.
  const [failed, setFailed] = useState(false)
  const choose = async (value: 'granted' | 'denied') => {
    setFailed(false)
    if (!(await decideAnalytics(value, 'banner'))) setFailed(true)
  }
  const [decided, setDecided] = useState(true)

  useEffect(() => {
    const update = () => setDecided(getConsent() !== null)
    update()
    window.addEventListener(CONSENT_EVENT, update)
    return () => window.removeEventListener(CONSENT_EVENT, update)
  }, [])

  if (decided) return null

  return (
    <section
      role="region"
      lang={locale}
      aria-label={t(locale, 'consentTitle')}
      className="consent-banner mx-auto mb-3 w-[calc(100%-1.5rem)] max-w-2xl rounded-card border border-border bg-surface p-4 shadow-lg sm:p-5"
    >
      <p className="text-sm">
        {t(locale, 'consentText')}{' '}
        <Link href={`/${locale}/cookies`} className="underline underline-offset-2">
          {t(locale, 'consentMore')}
        </Link>
      </p>
      {failed && <p role="alert">{choiceError(locale)}</p>}
      {/* Равнозначные кнопки: одинаковый размер и стиль (требование Германии). */}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={() => void choose('denied')}
          className={buttonClasses('primary', 'md', 'w-full sm:w-auto')}
        >
          {t(locale, 'consentDecline')}
        </button>
        <button
          type="button"
          onClick={() => void choose('granted')}
          className={buttonClasses('primary', 'md', 'w-full sm:w-auto')}
        >
          {t(locale, 'consentAccept')}
        </button>
      </div>
    </section>
  )
}

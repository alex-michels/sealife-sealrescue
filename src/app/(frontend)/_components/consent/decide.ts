import type { Locale } from '@/i18n/config'
import {
  CONSENT_VERSION,
  getConsent,
  hasReactionConsent,
  setConsent,
  type ConsentValue,
} from './consent'

type Purpose = 'analytics' | 'reactions'
type Method = 'banner' | 'settings' | 'reaction' | 'reject_all'
const last = { analytics: 0, reactions: 0 }

export function choiceError(lang: Locale) {
  return lang === 'ru'
    ? 'Не удалось сохранить выбор. Функция остаётся выключенной.'
    : 'Could not save your choice. The feature stays off.'
}

export async function decide(
  purpose: Purpose,
  value: ConsentValue,
  method: Method,
  apply: () => void,
): Promise<boolean> {
  const serial = ++last[purpose]
  const current = () =>
    purpose === 'analytics' ? getConsent() : hasReactionConsent() ? 'granted' : 'denied'
  const previous = current()
  const grant = value === 'granted'
  const decision = !grant && previous === 'granted' ? 'withdrawn' : value
  const root = document.documentElement
  const data = {
    purpose,
    decision,
    method,
    site: root.dataset.site,
    language: root.lang === 'ru' ? 'ru' : 'en',
    revision: CONSENT_VERSION[purpose],
  }

  // Withdrawal and rejection work immediately, even offline or during an in-flight grant.
  if (!grant) apply()
  try {
    const response = await fetch('/api/consent-events/record', {
      method: 'POST',
      mode: 'same-origin',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      redirect: 'error',
      keepalive: true,
      signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
    if (!grant || serial !== last[purpose]) return true
    if (response.status !== 204) return false
    if (current() === previous) apply()
    return current() === 'granted'
  } catch {
    return !grant || serial !== last[purpose]
  }
}

export function decideAnalytics(value: ConsentValue, method: Method) {
  return decide('analytics', value, method, () => setConsent(value))
}

/**
 * Согласие на аналитику (M0-T11). Opt-in: до явного согласия трекеры НЕ грузятся.
 *
 * Хранится в strictly-necessary consent-COOKIE (не в произвольном localStorage —
 * требование CLAUDE.md/COMPLIANCE §3). Версия — на случай изменения состава
 * трекеров: при апдейте старое согласие игнорируется и спрашивается заново.
 */
export const CONSENT_COOKIE = 'sl-consent'
import { CONSENT_VERSION } from '@/site/consentVersion'
export { CONSENT_VERSION }
export const CONSENT_EVENT = 'sl-consent-change'
const MAX_AGE = 60 * 60 * 24 * 180 // ~6 месяцев
export const REACTION_CONSENT_COOKIE = 'sl-reaction-consent'
export const REACTION_MAX_AGE = 30 * 24 * 60 * 60 // seconds

export type ConsentValue = 'granted' | 'denied'

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null
  try {
    const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`))
    return match ? decodeURIComponent(match[1] ?? '') : null
  } catch {
    return null
  }
}

/** Separate strictly necessary preference. No analytics choice grants reaction storage. */
export function hasReactionConsent() {
  return readCookie(REACTION_CONSENT_COOKIE) === `granted.v${CONSENT_VERSION.reactions}`
}

export function writeReactionConsent(enabled: boolean): boolean {
  const choice = (enabled ? 'granted.v' : 'denied.v') + CONSENT_VERSION.reactions
  try {
    const secure = window.location.protocol === 'https:' ? '; Secure' : ''
    document.cookie = `${REACTION_CONSENT_COOKIE}=${choice}; Path=/; Max-Age=${REACTION_MAX_AGE}; SameSite=Lax${secure}`
    return readCookie(REACTION_CONSENT_COOKIE) === choice
  } catch {
    return false
  }
}

/** Текущий выбор или null, если пользователь ещё не решал (или версия устарела). */
export function getConsent(): ConsentValue | null {
  const raw = readCookie(CONSENT_COOKIE)
  if (!raw) return null
  const [value, version, ...extra] = raw.split('.')
  if (extra.length) return null
  // Respect an earlier refusal until its cookie expires. V1 grants cannot load analytics.
  if (value === 'denied' && version === 'v1') return 'denied'
  if (version !== `v${CONSENT_VERSION.analytics}`) return null
  return value === 'granted' || value === 'denied' ? value : null
}

/** Сохранить выбор (consent-cookie) и оповестить компоненты (баннер, аналитика). */
export function setConsent(value: ConsentValue): void {
  if (typeof document === 'undefined') return
  try {
    const secure = window.location.protocol === 'https:' ? '; Secure' : ''
    document.cookie = `${CONSENT_COOKIE}=${value}.v${CONSENT_VERSION.analytics}; path=/; max-age=${MAX_AGE}; samesite=lax${secure}`
  } catch {
    // A blocked cookie cannot enable analytics or prevent opting out of other storage.
    return
  }
  window.dispatchEvent(new Event(CONSENT_EVENT))
}

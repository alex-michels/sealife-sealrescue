'use client'

import { useCallback, useMemo, useState, useSyncExternalStore } from 'react'
import { reactionEmojis, reactionKey, type ReactionEmoji } from '@/content/reactions'
import type { Locale } from '@/i18n/config'
import { choiceError, decide } from './decide'
import { hasReactionConsent, REACTION_MAX_AGE, writeReactionConsent } from './consent'

export const MEMORY_KEY = 'sl-reaction-memory'
const LIMIT = 100
const TTL = REACTION_MAX_AGE * 1000
type Mark = { key: string; emoji: ReactionEmoji; expiresAt: number }
type Memory = { enabled: boolean; blocked: boolean; entries: readonly Mark[] }
const off: Memory = { enabled: false, blocked: false, entries: [] }
// An existing granted cookie may become read-only. Honour withdrawal in this tab regardless.
let withdrawalBlocked = false

// Only UI marks. Counts and rate limits always come from the server.
function decode(raw: string, now: number): Mark[] {
  if (raw.length > 16_384) return []
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return []
  }
  if (
    !value ||
    typeof value !== 'object' ||
    !('version' in value) ||
    value.version !== 1 ||
    !('entries' in value) ||
    !Array.isArray(value.entries)
  )
    return []
  const marks: Mark[] = []
  for (const entry of value.entries.slice(-LIMIT)) {
    if (!entry || typeof entry !== 'object') continue
    const { key, emoji, expiresAt } = entry
    if (
      typeof key !== 'string' ||
      !/^content:[1-9]\d{0,15}$/.test(key) ||
      !reactionEmojis.includes(emoji) ||
      !Number.isSafeInteger(expiresAt) ||
      expiresAt <= now ||
      expiresAt > now + TTL
    )
      continue
    marks.push({ key, emoji, expiresAt })
  }
  return marks
}

function save(entries: readonly Mark[]) {
  if (entries.length)
    window.localStorage.setItem(MEMORY_KEY, JSON.stringify({ version: 1, entries }))
  else window.localStorage.removeItem(MEMORY_KEY)
}

export function readReactionMemory(): Memory {
  // Even obtaining window.localStorage can throw in a restricted browser.
  if (!hasReactionConsent()) return off
  if (withdrawalBlocked) return { ...off, blocked: true }
  try {
    const raw = window.localStorage.getItem(MEMORY_KEY)
    const entries = raw ? decode(raw, Date.now()) : []
    if (raw !== null && raw !== JSON.stringify({ version: 1, entries })) save(entries)
    return { enabled: true, blocked: false, entries }
  } catch {
    return { ...off, enabled: true, blocked: true }
  }
}

// One subscription per window, shared by the controls and all visible articles.
const listeners = new Set<() => void>()
let current = off
let channel: BroadcastChannel | undefined
let timer: number | undefined

function publish(next: Memory) {
  current = next
  if (!listeners.size) return
  window.clearTimeout(timer)
  if (next.enabled && !next.blocked) {
    const earliest = Math.min(...next.entries.map((entry) => entry.expiresAt))
    timer = window.setTimeout(sync, Math.max(0, Math.min(3_600_000, earliest - Date.now())))
  }
  for (const listener of listeners) listener()
}

function sync() {
  publish(readReactionMemory())
}

function onStorage(event: StorageEvent) {
  if (event.key === MEMORY_KEY || event.key === null) sync()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (listeners.size === 1) {
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus', sync)
    window.addEventListener('pageshow', sync)
    try {
      // Cookie-only changes have no storage event. Broadcast a refresh, never a mark.
      channel = new window.BroadcastChannel('sl-reaction-preference')
      channel.onmessage = sync
    } catch {
      // Focus and pageshow still refresh the choice when channels are blocked.
    }
    sync()
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size) return
    window.clearTimeout(timer)
    window.removeEventListener('storage', onStorage)
    window.removeEventListener('focus', sync)
    window.removeEventListener('pageshow', sync)
    channel?.close()
    channel = undefined
    current = off
  }
}

export function setReactionMemoryEnabled(enabled: boolean) {
  const wasEnabled = hasReactionConsent()
  let blocked = false
  if (enabled && !writeReactionConsent(true)) {
    publish({ ...off, blocked: true })
    return
  }
  try {
    // Clear on withdrawal while access is still granted. A fresh grant starts empty.
    if (enabled !== wasEnabled) window.localStorage.removeItem(MEMORY_KEY)
  } catch {
    blocked = true
  }
  withdrawalBlocked = (!enabled || blocked) && !writeReactionConsent(false)
  if (withdrawalBlocked) blocked = true
  publish(blocked ? { ...off, blocked } : readReactionMemory())
  channel?.postMessage(null)
}

export function rememberReaction(contentId: number, emoji: ReactionEmoji) {
  if (!Number.isSafeInteger(contentId) || contentId <= 0 || !reactionEmojis.includes(emoji)) return
  // Recheck the cookie after the network round trip, including withdrawal in another tab.
  const state = readReactionMemory()
  if (!state.enabled || state.blocked) return publish(state)
  const key = reactionKey(contentId)
  if (state.entries.some((mark) => mark.key === key && mark.emoji === emoji)) return
  const entries = [...state.entries, { key, emoji, expiresAt: Date.now() + TTL }].slice(-LIMIT)
  try {
    save(entries)
    publish({ ...state, entries })
  } catch {
    publish({ ...state, blocked: true })
  }
}

const snapshot = () => current
const serverSnapshot = () => off

export function useReactionMemory(contentId: number) {
  const { entries } = useSyncExternalStore(subscribe, snapshot, serverSnapshot)
  const remembered = useMemo<readonly ReactionEmoji[]>(
    () =>
      reactionEmojis.filter((emoji) =>
        entries.some((mark) => mark.key === reactionKey(contentId) && mark.emoji === emoji),
      ),
    [contentId, entries],
  )
  const remember = useCallback(
    (emoji: ReactionEmoji) => rememberReaction(contentId, emoji),
    [contentId],
  )
  return { remembered, remember }
}

export function chooseReactionMemory(
  enabled: boolean,
  method: 'settings' | 'reaction' | 'reject_all',
) {
  return decide('reactions', enabled ? 'granted' : 'denied', method, () =>
    setReactionMemoryEnabled(enabled),
  )
}

export function ReactionMemorySetting({
  locale,
  settings = false,
}: {
  locale: Locale
  settings?: boolean
}) {
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const change = async (active: boolean) => {
    setPending(active)
    setFailed(false)
    const ok = await chooseReactionMemory(active, settings ? 'settings' : 'reaction')
    setPending(false)
    setFailed(!ok)
  }
  const { enabled, blocked } = useSyncExternalStore(subscribe, snapshot, serverSnapshot)
  return (
    <div className="text-sm text-muted">
      <label className="inline-flex min-h-8 cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-link"
          checked={enabled || pending}
          aria-busy={pending}
          onChange={(event) => void change(event.currentTarget.checked)}
        />
        {locale === 'ru'
          ? 'Запоминать мои реакции на этом устройстве 30 дней'
          : 'Remember my reactions on this device for 30 days'}
      </label>
      {failed && <p role="alert">{choiceError(locale)}</p>}
      {blocked && (
        <p role="status">
          {locale === 'ru'
            ? 'Браузер ограничил доступ к хранилищу. Настройки могли не сохраниться.'
            : 'Storage is blocked. Your preference may not have been saved.'}
        </p>
      )}
    </div>
  )
}

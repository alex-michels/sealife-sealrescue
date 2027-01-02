'use client'

import Image from 'next/image'
import { createContext, useContext, useReducer, useSyncExternalStore, type ReactNode } from 'react'
import { emptyAlbum, shore, spots, toggleSpot, type Album, type Spot } from '@/content/shoreBadges'
import type { Locale } from '@/i18n/config'
import { badgeUrl } from '@/site/shoreBadge'
import { buttonClasses } from '../ui/Button'

type Trail = {
  album: Album
  locale: Locale
  toggle: (spot: Spot) => void
  provenance: ReactNode
}

const TrailContext = createContext<Trail | null>(null)

function useTrail() {
  const trail = useContext(TrailContext)
  if (!trail) throw new Error('BadgeTrail missing')
  return trail
}

// No client-side navigation or persistent player state. Home content stays in server slots.
export function BadgeTrail({
  locale,
  provenance,
  children,
}: {
  locale: Locale
  provenance: ReactNode
  children: ReactNode
}) {
  const [album, toggle] = useReducer(toggleSpot, emptyAlbum)
  const copy = shore[locale]
  const last = album.found.at(-1)
  const next = spots.find((item) => !album.found.includes(item))
  return (
    <TrailContext.Provider value={{ locale, album, toggle, provenance }}>
      <div className="mx-auto max-w-5xl px-5 py-10">
        <p role="status" className="sr-only">
          {last &&
            `${copy[last].title}. ${copy.count} · ${album.found.length} / ${spots.length}. ${next ? copy[next].clue : copy.complete}`}
        </p>
        {children}
      </div>
    </TrailContext.Provider>
  )
}

// Present ordinary decorative art in the initial document. No inert controls without JS.
const subscribe = () => () => {}
export function BeachMark({ spot, children }: { spot: Spot; children: ReactNode }) {
  const { locale, album, toggle } = useTrail()
  const enabled = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  )
  const base =
    'relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full'
  if (!enabled) return <span className={base}>{children}</span>
  const earned = album.found.includes(spot)
  return (
    <button
      type="button"
      className={base + ' cursor-pointer hover:bg-surface-info focus-visible:bg-surface-info'}
      aria-controls={`shore-${spot}`}
      aria-expanded={album.open.includes(spot)}
      aria-label={shore[locale][spot].action}
      onClick={() => toggle(spot)}
    >
      {children}
      <span aria-hidden="true" className="absolute -right-1 top-0 text-sm font-bold text-primary">
        {earned ? '✓' : '✦'}
      </span>
    </button>
  )
}

export function BadgePocket({ spot }: { spot: Spot }) {
  const { album, locale, provenance } = useTrail()
  const expanded = album.open.includes(spot)
  const url = expanded ? badgeUrl(locale, spot, album.found) : null
  const t = shore[locale]
  const next = spots.find((item) => !album.found.includes(item))
  return (
    <div id={`shore-${spot}`} hidden={!expanded}>
      {url && (
        <div className="mx-auto mt-3 mb-6 flex max-w-2xl flex-col items-center gap-4 rounded-card border border-border-cool bg-surface p-4 sm:flex-row sm:gap-6 sm:p-6">
          <Image unoptimized src={url} alt="" width={148} height={148} className="shrink-0" />
          <div className="min-w-0">
            <p className="font-mono text-sm text-muted">
              {t.count} · {album.found.length} / {spots.length}
            </p>
            <p className="mt-1 text-xl font-bold text-primary">{t[spot].title}</p>
            <p className="mt-1">{t[spot].story}</p>
            <p className="mt-3 font-medium">{next ? t[next].clue : t.complete}</p>
            <a
              className={buttonClasses('primary', 'md', 'mt-4 max-w-full')}
              download={`sealife-${spot}-${locale}.svg`}
              href={url}
            >
              {t.save} · SVG
              <span className="sr-only">{t[spot].title}</span>
            </a>
            <p className="mt-2 text-sm text-muted">{t.note}</p>
            {provenance}
            {!next && album.found.at(-1) === spot && (
              <div data-score-guide className="mt-4 border-t border-border pt-3">
                <p className="text-sm">{t.boards}</p>
                <div className="mt-2 flex flex-wrap gap-3">
                  <a
                    className="inline-flex min-h-11 items-center text-link underline underline-offset-4"
                    href={`/${locale}/quizzes`}
                  >
                    {t.quizzes}
                  </a>
                  <a
                    className="inline-flex min-h-11 items-center text-link underline underline-offset-4"
                    href={`/${locale}/games`}
                  >
                    {t.games}
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

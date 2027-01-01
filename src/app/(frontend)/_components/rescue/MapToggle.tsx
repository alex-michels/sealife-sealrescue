'use client'

import { useState, type ComponentType } from 'react'
import type { Locale } from '@/i18n/config'
import { t } from '@/i18n/ui'
import type { Point } from '@/rescue/mapViewport'
import type { CenterStatus } from '../ui/StatusDot'
import { buttonClasses } from '../ui/Button'

export type Marker = {
  slug: string
  name: string
  place: string
  point: Point
  status: CenterStatus
  verified: boolean
  dispatchOnly: boolean
}
export type MapProps = { markers: Marker[]; locale: Locale }

/** Keep both the interactive module and local map asset off the emergency list's critical path. */
export function MapToggle({ markers, locale }: MapProps) {
  const [open, setOpen] = useState(false)
  const [Map, setMap] = useState<ComponentType<MapProps>>()
  const [failed, setFailed] = useState(false)

  async function load() {
    setFailed(false)
    try {
      const { CenterMap } = await import('./CenterMap')
      setMap(() => CenterMap)
    } catch {
      setFailed(true)
    }
  }

  if (!markers.length) return null
  return (
    <div className="mb-5">
      <button
        type="button"
        id="center-map-toggle"
        className={buttonClasses('ghost', 'md', 'scroll-mt-24')}
        aria-expanded={open}
        aria-controls="center-map"
        onClick={() => {
          if (!open && !Map) void load()
          setOpen(!open)
        }}
      >
        {t(locale, open ? 'mapHide' : 'mapToggle')}
      </button>
      <div id="center-map" hidden={!open}>
        {open &&
          (Map ? (
            <Map key={markers.map((m) => m.slug).join('/')} markers={markers} locale={locale} />
          ) : failed ? (
            <div className="my-4" role="alert">
              <p>
                {locale === 'ru'
                  ? 'Карта не загрузилась. Все контакты есть в списке выше.'
                  : 'The map could not load. All contacts are listed above.'}
              </p>
              <button type="button" className={buttonClasses('ghost', 'md')} onClick={load}>
                {t(locale, 'retry')}
              </button>
            </div>
          ) : (
            <p role="status">{t(locale, 'loading')}</p>
          ))}
      </div>
    </div>
  )
}

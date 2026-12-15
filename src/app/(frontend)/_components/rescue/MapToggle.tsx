'use client'

import { useState } from 'react'
import type { Locale } from '@/i18n/config'
import { t } from '@/i18n/ui'
import { buttonClasses } from '../ui/Button'

export type Marker = { slug: string; name: string; point: [number, number] }

/** Local equirectangular map. The index remains usable for coincident coordinates. */
export function MapToggle({ markers, locale }: { markers: Marker[]; locale: Locale }) {
  const [open, setOpen] = useState(false)
  const [selected, select] = useState<string>()
  if (!markers.length) return null
  return (
    <div className="mb-5">
      <button
        type="button"
        className={buttonClasses('ghost', 'sm')}
        aria-expanded={open}
        aria-controls="center-map"
        onClick={() => setOpen(!open)}
      >
        {t(locale, open ? 'mapHide' : 'mapToggle')}
      </button>
      <div id="center-map" hidden={!open}>
        {open && (
          <figure className="mt-3">
            <figcaption className="mb-2 text-sm">
              {t(locale, 'mapLabel')} · {markers.length}
            </figcaption>
            <div
              className="relative aspect-[2/1] overflow-hidden rounded-card border border-border bg-surface-info"
              aria-hidden="true"
            >
              <div
                className="absolute inset-0 bg-text opacity-20"
                style={{ mask: 'url(/maps/land.svg) center / 100% 100% no-repeat' }}
              />
              {markers.map(({ slug, point: [lng, lat] }, i) => (
                <span
                  key={slug}
                  className={`absolute flex size-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-surface font-mono text-xs text-white ${selected === slug ? 'z-10 bg-critical' : 'bg-primary'}`}
                  style={{ left: `${(lng + 180) / 3.6}%`, top: `${(90 - lat) / 1.8}%` }}
                >
                  {i + 1}
                </span>
              ))}
            </div>
            <ol className="mt-2 flex flex-wrap gap-x-4">
              {markers.map(({ slug, name }, i) => (
                <li key={slug}>
                  <a
                    href={`#center-${slug}`}
                    className="inline-block min-h-8 py-1 text-link underline"
                    onFocus={() => select(slug)}
                    onMouseEnter={() => select(slug)}
                  >
                    {i + 1}. {name}
                  </a>
                </li>
              ))}
            </ol>
          </figure>
        )}
      </div>
    </div>
  )
}

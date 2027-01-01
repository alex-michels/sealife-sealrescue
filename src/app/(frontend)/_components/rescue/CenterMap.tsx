import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { t } from '@/i18n/ui'
import { fit, maxZoom, pan, pins, viewport, world, type View } from '@/rescue/mapViewport'
import { buttonClasses } from '../ui/Button'
import { statusLabel } from '../ui/StatusDot'
import type { MapProps } from './MapToggle'

const labels = {
  en: {
    caution: 'Coastlines are approximate. Service areas may extend beyond the pins. Call first.',
    help: 'Use + and − to zoom. Drag or use the arrows to pan. Home fits all centers. Select a group (×) for its contacts.',
    map: 'Interactive map',
    controls: 'Map controls',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    fit: 'Fit all',
    world: 'World',
    directions: ['West', 'North', 'South', 'East'],
    cluster: 'Show centers in this group',
    index: 'Map index',
    locate: 'Locate on map',
    area: 'Selected on map',
    location: 'Coordinates',
    all: 'Show all',
    error: 'The coastline could not load. Use the center links below.',
    none: 'No pins in view. Choose Fit all to return.',
  },
  ru: {
    caution:
      'Береговая линия условная. По метке нельзя определить зону обслуживания. Сначала позвоните.',
    help: 'Масштаб меняют + и −. Сдвигайте карту перетаскиванием или стрелками. Home вернёт все центры. Нажмите на группу (×), чтобы выбрать центр.',
    map: 'Интерактивная карта',
    controls: 'Управление картой',
    zoomIn: 'Приблизить',
    zoomOut: 'Отдалить',
    fit: 'Все точки',
    world: 'Весь мир',
    directions: ['На запад', 'На север', 'На юг', 'На восток'],
    cluster: 'Показать центры в группе',
    index: 'Указатель карты',
    locate: 'Найти на карте',
    area: 'Выбрано на карте',
    location: 'Координаты',
    all: 'Показать все',
    error: 'Береговая линия не загрузилась. Ссылки на центры доступны ниже.',
    none: 'Здесь нет меток. Нажмите «Все точки», чтобы вернуться.',
  },
}

const arrows = [
  ['ArrowLeft', '←', -1, 0],
  ['ArrowUp', '↑', 0, -1],
  ['ArrowDown', '↓', 0, 1],
  ['ArrowRight', '→', 1, 0],
] as const
const control =
  'size-11 rounded-btn border border-border-cool bg-surface text-lg font-semibold hover:bg-surface-info disabled:opacity-50'

export function CenterMap({ markers, locale }: MapProps) {
  const copy = labels[locale]
  const canvas = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [position, setPosition] = useState<View>()
  const [selected, setSelected] = useState<number>()
  const [group, setGroup] = useState<number[]>()
  const [land, setLand] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setSize({ width, height })
    })
    observer.observe(canvas.current!)
    return () => observer.disconnect()
  }, [])

  const points = markers.map((m) => m.point)
  const view = viewport(position ?? fit(points, size), size)
  const visible = pins(points, view, selected)
  const drag = useRef<{ id: number; x: number; y: number; from: typeof view } | null>(null)

  function reset(next?: View) {
    setPosition(next)
    setSelected(undefined)
    setGroup(undefined)
  }

  function move(x: number, y: number) {
    setPosition(pan(view, (x * size.width) / 4, (y * size.height) / 4))
  }

  function zoom(factor: number) {
    setPosition({ lng: view.lng, lat: view.lat, zoom: view.zoom * factor })
  }

  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.target !== event.currentTarget)
      return
    const direction = arrows.find(([key]) => key === event.key)
    if (direction) move(direction[2], direction[3])
    else if (event.key === '+' || event.key === '=') zoom(2)
    else if (event.key === '-') zoom(0.5)
    else if (event.key === 'Home') reset()
    else return
    event.preventDefault()
  }

  function inspect(indices: number[]) {
    setGroup(indices)
    setSelected(indices.length === 1 ? indices[0] : undefined)
    heading.current?.focus()
  }

  function locate(i: number) {
    const [lng, lat] = points[i]
    setSelected(i)
    setPosition({ lng, lat, zoom: Math.max(view.zoom, 8) })
    canvas.current?.focus()
  }

  const step = view.zoom >= 16 ? 1 : view.zoom >= 4 ? 5 : 30
  function canMove(dx: number, dy: number) {
    const next = viewport(pan(view, dx, dy), size)
    return next.lng !== view.lng || next.lat !== view.lat
  }
  return (
    <figure className="mt-4 rounded-card border border-border bg-surface p-3 sm:p-5">
      <figcaption className="text-lg font-semibold">
        {t(locale, 'mapLabel')} · {markers.length}
      </figcaption>
      <p className="mt-1 text-sm">{copy.caution}</p>
      <div
        role="group"
        aria-label={copy.controls}
        className="my-3 flex flex-wrap items-center gap-2"
      >
        <div className="flex items-center gap-1">
          <button
            type="button"
            className={control}
            disabled={view.zoom === 1}
            aria-label={copy.zoomOut}
            onClick={() => zoom(0.5)}
          >
            −
          </button>
          <span className="min-w-10 text-center font-mono text-sm" aria-live="polite">
            {view.zoom}×
          </span>
          <button
            type="button"
            className={control}
            disabled={view.zoom === maxZoom}
            aria-label={copy.zoomIn}
            onClick={() => zoom(2)}
          >
            +
          </button>
        </div>
        <div className="flex gap-1">
          {arrows.map(([key, symbol, dx, dy], i) => (
            <button
              key={key}
              type="button"
              className={control}
              aria-label={copy.directions[i]}
              disabled={!canMove(dx, dy)}
              onClick={() => move(dx, dy)}
            >
              {symbol}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={buttonClasses('ghost', 'sm', 'min-h-11')}
          onClick={() => reset(world)}
        >
          {copy.world}
        </button>
        <button
          type="button"
          className={buttonClasses('primary', 'sm', 'min-h-11')}
          onClick={() => reset()}
        >
          {copy.fit}
        </button>
      </div>
      <p className="mb-2 text-sm text-muted" id="map-keys">
        {copy.help}
      </p>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div
          ref={canvas}
          role="group"
          tabIndex={0}
          aria-label={copy.map}
          aria-describedby="map-keys"
          className="relative h-64 min-w-0 cursor-grab touch-pinch-zoom overflow-hidden rounded-btn bg-surface-info select-none active:cursor-grabbing sm:h-96"
          onKeyDown={onKey}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0 || event.target !== event.currentTarget)
              return
            event.currentTarget.setPointerCapture(event.pointerId)
            drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, from: view }
          }}
          onPointerMove={(event) => {
            const start = drag.current
            if (start?.id === event.pointerId) {
              setPosition(pan(start.from, start.x - event.clientX, start.y - event.clientY))
            }
          }}
          onLostPointerCapture={() => {
            drag.current = null
          }}
        >
          {land === 'error' ? (
            <div className="p-5" role="alert">
              <p>{copy.error}</p>
              <button
                type="button"
                className={buttonClasses('ghost', 'md', 'mt-4')}
                onClick={() => setLand('loading')}
              >
                {t(locale, 'retry')}
              </button>
            </div>
          ) : (
            <>
              {size.width > 0 && (
                <svg
                  aria-hidden="true"
                  focusable="false"
                  viewBox={view.viewBox}
                  className="pointer-events-none absolute inset-0 size-full text-link"
                >
                  <defs>
                    <pattern
                      id="graticule"
                      width={step}
                      height={step}
                      patternUnits="userSpaceOnUse"
                    >
                      <path
                        d={`M0 ${step}V0H${step}`}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2 / view.scale}
                      />
                    </pattern>
                  </defs>
                  <image
                    href="/maps/land.svg"
                    width="360"
                    height="180"
                    opacity=".21"
                    onLoad={() => setLand('ready')}
                    onError={() => setLand('error')}
                  />
                  <rect width="360" height="180" fill="url(#graticule)" opacity=".22" />
                </svg>
              )}
              {land === 'loading' ? (
                <p className="pointer-events-none p-5" role="status">
                  {t(locale, 'loading')}
                </p>
              ) : visible.length === 0 ? (
                <p
                  className="pointer-events-none relative m-3 rounded-btn bg-surface p-3"
                  role="status"
                >
                  {copy.none}
                </p>
              ) : (
                visible.map(({ x, y, indices }) => {
                  const index = indices[0]
                  const cluster = indices.length > 1
                  const active = selected === index
                  return (
                    <button
                      key={markers[index].slug}
                      type="button"
                      className={`absolute flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-surface font-mono text-sm text-white shadow-sm hover:ring-2 hover:ring-text ${cluster ? 'bg-link' : 'bg-primary'} ${active ? 'ring-2 ring-text' : ''}`}
                      style={{ left: x, top: y }}
                      aria-label={
                        cluster
                          ? `${copy.cluster} · ${indices.length}`
                          : `${index + 1}. ${markers[index].name}`
                      }
                      aria-controls="map-index"
                      onClick={() => inspect(indices)}
                    >
                      {cluster ? `×${indices.length}` : index + 1}
                    </button>
                  )
                })
              )}
            </>
          )}
        </div>
        <div id="map-index" className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 ref={heading} tabIndex={-1} className="scroll-mt-24 text-base">
              {group ? copy.area : copy.index} · {group?.length ?? markers.length}
            </h3>
            {group && (
              <button
                type="button"
                className="min-h-8 text-sm text-link underline"
                onClick={() => {
                  setGroup(undefined)
                  heading.current?.focus()
                }}
              >
                {copy.all}
              </button>
            )}
          </div>
          <ol
            key={group?.join(',') ?? 'all'}
            className="mt-1 max-h-80 space-y-1 overflow-y-auto p-1"
          >
            {(group ?? markers.map((_, i) => i)).map((i) => {
              const m = markers[i]
              return (
                <li
                  key={m.slug}
                  className={`flex items-start gap-2 rounded-btn p-2 ${selected === i ? 'bg-surface-info' : ''}`}
                >
                  <button
                    type="button"
                    className="size-10 shrink-0 rounded-full bg-primary font-mono text-sm text-white"
                    aria-label={`${copy.locate} · ${i + 1}. ${m.name}`}
                    disabled={land !== 'ready'}
                    aria-pressed={selected === i}
                    onClick={() => locate(i)}
                  >
                    {i + 1}
                  </button>
                  <div className="min-w-0">
                    <a
                      href={`#center-${m.slug}`}
                      className="inline-block min-h-6 font-semibold text-link underline"
                    >
                      {m.name}
                    </a>
                    <p className="text-sm text-muted">{m.place}</p>
                    <p className="text-sm">{statusLabel(m.status, locale)}</p>
                    <p className="text-sm">
                      {copy.location} ·{' '}
                      {t(locale, m.verified ? 'fieldVerified' : 'fieldUnverified')}
                    </p>
                    {m.dispatchOnly && (
                      <p className="text-sm font-semibold">{t(locale, 'dispatchOnly')}</p>
                    )}
                  </div>
                </li>
              )
            })}
          </ol>
        </div>
      </div>
    </figure>
  )
}

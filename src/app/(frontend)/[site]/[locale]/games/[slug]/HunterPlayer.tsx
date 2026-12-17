'use client'

import { useEffect, useRef, useState } from 'react'
import type { Locale } from '@/i18n/config'
import { Button } from '@/app/(frontend)/_components/ui/Button'

const controls = {
  en: { expand: 'Expand', collapse: 'Exit' },
  ru: { expand: 'Развернуть', collapse: 'Свернуть' },
}

type Props = { src: string; title: string; locale: Locale }

export function HunterPlayer({ src, title, locale }: Props) {
  const player = useRef<HTMLDialogElement>(null)
  const game = useRef<HTMLIFrameElement>(null)
  const [expanded, setExpanded] = useState(false)

  // Promote the same frame to the top layer. Reparenting or rendering a second
  // iframe reloads the game and loses the current round and play token.
  function resizePlayer(expand: boolean) {
    const dialog = player.current
    if (!dialog) return
    dialog.close()
    if (expand) dialog.showModal()
    else dialog.show()
    setExpanded(expand)
  }

  // Escape in a frame never bubbles to the dialog. Let the game consume it
  // first (pause, dismiss an in-game panel), then offer a way back to the page.
  useEffect(() => {
    const frame = game.current
    if (!expanded || !frame) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.repeat && !event.defaultPrevented) resizePlayer(false)
    }
    const listen = () => frame.contentDocument?.defaultView?.addEventListener('keydown', onKeyDown)
    listen()
    frame.addEventListener('load', listen)
    frame.focus({ preventScroll: true })
    return () => {
      frame.removeEventListener('load', listen)
      frame.contentDocument?.defaultView?.removeEventListener('keydown', onKeyDown)
    }
  }, [expanded])

  // Reserve the inline space and apply fixed positioning as soon as the
  // dialog is promoted, before the browser moves focus into it.
  return (
    <div className="h-[clamp(20rem,calc(100svh-10.5rem),43rem)] max-h-[96svh]">
      <dialog
        ref={player}
        open
        aria-label={title}
        onCancel={(event) => {
          event.preventDefault()
          if (expanded) resizePlayer(false)
        }}
        className="static m-0 flex h-full w-full flex-col bg-transparent text-text [&:modal]:fixed [&:modal]:inset-0 [&:modal]:h-dvh [&:modal]:max-h-none [&:modal]:max-w-none [&:modal]:overscroll-contain [&:modal]:bg-bg"
      >
        <div
          className={`flex items-center justify-between gap-2 ${expanded ? 'px-3 py-1' : 'pb-3 pt-1'}`}
        >
          <h1 className={expanded ? 'truncate text-base' : 'text-lg sm:text-2xl'}>{title}</h1>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="shrink-0 cursor-pointer"
            aria-expanded={expanded}
            onClick={() => resizePlayer(!expanded)}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d={
                  expanded
                    ? 'M1 6h5V1m4 0v5h5m0 4h-5v5m-4 0v-5H1'
                    : 'M1 6V1h5m4 0h5v5m0 4v5h-5m-4 0H1v-5'
                }
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            {expanded ? controls[locale].collapse : controls[locale].expand}
          </Button>
        </div>
        <iframe
          ref={game}
          src={src}
          title={title}
          className={`block min-h-0 w-full flex-1 bg-surface-info ${expanded ? '' : 'rounded-2xl border border-border sm:rounded-card'}`}
          loading="lazy"
          allow="fullscreen; autoplay"
        />
      </dialog>
    </div>
  )
}

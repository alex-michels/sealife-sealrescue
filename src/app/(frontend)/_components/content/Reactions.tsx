'use client'

import { useId, useRef, useState } from 'react'
import { reactionEmojis, type ReactionEmoji } from '@/content/reactions'
import type { Locale } from '@/i18n/config'
import { ReactionMemorySetting, useReactionMemory } from '../consent/reactionMemory'

const copy = {
  en: {
    title: 'Reactions',
    labels: { '🦭': 'Seal', '❤️': 'Love', '😂': 'Laugh', '😭': 'Cry' },
    hint: 'Choose one or more reactions.',
    sending: 'Sending…',
    saved: 'Reaction added.',
    limited: 'Too many reactions. Wait a moment and try again.',
    gone: 'Reactions are no longer available for this post.',
    failed: 'Could not confirm your reaction. Reload the page to check the count.',
  },
  ru: {
    title: 'Реакции',
    labels: { '🦭': 'Тюлень', '❤️': 'Любовь', '😂': 'Смех', '😭': 'Слёзы' },
    hint: 'Можно выбрать несколько разных реакций.',
    sending: 'Отправляем…',
    saved: 'Реакция добавлена.',
    limited: 'Слишком много реакций. Немного подождите и попробуйте снова.',
    gone: 'Для этого материала реакции больше недоступны.',
    failed: 'Не удалось подтвердить реакцию. Обновите страницу, чтобы проверить счётчик.',
  },
}

type Counts = Partial<Record<ReactionEmoji, number>>
type Failure = 'limited' | 'gone' | 'failed'
type Feedback = { emoji: ReactionEmoji; state: 'sending' | 'saved' | Failure }

async function increment(
  contentId: number,
  locale: Locale,
  emoji: ReactionEmoji,
): Promise<number | Failure> {
  try {
    const response = await fetch('/api/reactions/increment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contentId, locale, emoji }),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    })
    if (response.status === 429) return 'limited'
    if (response.status === 404) return 'gone'
    if (response.status !== 200) return 'failed'
    const data: unknown = await response.json()
    if (!data || typeof data !== 'object' || !('count' in data)) return 'failed'
    const { count } = data
    return typeof count === 'number' && Number.isSafeInteger(count) && count > 0 ? count : 'failed'
  } catch {
    // The server might already have incremented the counter. Never retry a POST automatically.
    return 'failed'
  }
}

export function Reactions({
  contentId,
  locale,
  initialCounts,
}: {
  contentId: number
  locale: Locale
  initialCounts: Counts
}) {
  const titleId = useId()
  const t = copy[locale]
  const { remembered, remember } = useReactionMemory(contentId)
  const [sent, setSent] = useState<Counts>({})
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const locked = useRef(new Set<ReactionEmoji>())
  const sending = feedback?.state === 'sending'
  const error = feedback && !sending && feedback.state !== 'saved'

  async function react(emoji: ReactionEmoji) {
    // Lock synchronously, before React has rendered the disabled button.
    if (sending || locked.current.has(emoji) || remembered.includes(emoji)) return
    locked.current.add(emoji)
    setFeedback({ emoji, state: 'sending' })
    const result = await increment(contentId, locale, emoji)
    if (typeof result !== 'number') {
      locked.current.delete(emoji)
      setFeedback({ emoji, state: result })
      return
    }
    setSent((previous) => ({ ...previous, [emoji]: result }))
    setFeedback({ emoji, state: 'saved' })
    remember(emoji)
  }

  return (
    <div role="group" aria-labelledby={titleId} className="mt-8 border-t border-border pt-5">
      <h2 id={titleId} className="text-xl">
        {t.title}
      </h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {reactionEmojis.map((emoji) => {
          const pressed = sent[emoji] !== undefined || remembered.includes(emoji)
          return (
            <button
              key={emoji}
              type="button"
              aria-pressed={pressed}
              aria-busy={sending && feedback?.emoji === emoji}
              disabled={pressed || sending || feedback?.state === 'gone'}
              onClick={() => void react(emoji)}
              className="inline-flex min-h-11 max-w-full flex-wrap items-center justify-center gap-2 rounded-btn border border-border-cool bg-surface px-3 py-2 text-sm font-medium enabled:cursor-pointer enabled:hover:border-link enabled:hover:bg-surface-info aria-busy:cursor-progress aria-pressed:border-primary aria-pressed:bg-surface-info aria-pressed:text-primary"
            >
              <span aria-hidden="true" className="text-lg">
                {emoji}
              </span>
              <span className="sr-only sm:not-sr-only">{t.labels[emoji]}</span>{' '}
              <span className="font-mono [overflow-wrap:anywhere]">
                {sent[emoji] ?? initialCounts[emoji] ?? 0}
              </span>
              {pressed && <span aria-hidden="true">✓</span>}
            </button>
          )
        })}
      </div>
      <p role={error ? 'alert' : 'status'} className="mt-3 mb-2 text-sm">
        {feedback ? `${t.labels[feedback.emoji]} · ${t[feedback.state]}` : t.hint}
      </p>
      <ReactionMemorySetting locale={locale} />
    </div>
  )
}

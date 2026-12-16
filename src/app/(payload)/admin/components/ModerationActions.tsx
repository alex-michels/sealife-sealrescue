'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import type { Locale } from '@/i18n/config'
import type { UserSubmission } from '@/payload-types'

const copy = {
  en: {
    approved: 'Approve',
    rejected: 'Reject',
    pending: 'Reopen',
    saving: 'Saving decision…',
    saved: 'Decision saved. Updating the queue…',
    conflict: 'This submission has changed. Reload and review it before deciding.',
    error: 'Could not confirm the decision. Reload to check the current status.',
    reload: 'Reload',
  },
  ru: {
    approved: 'Одобрить',
    rejected: 'Отклонить',
    pending: 'Вернуть на проверку',
    saving: 'Сохраняем решение…',
    saved: 'Решение сохранено. Обновляем очередь…',
    conflict: 'Обращение изменилось. Обновите страницу и проверьте его перед принятием решения.',
    error: 'Не удалось подтвердить решение. Обновите страницу и проверьте текущий статус.',
    reload: 'Обновить',
  },
}

type Status = NonNullable<UserSubmission['status']>
type State = 'idle' | 'saving' | 'saved' | 'conflict' | 'error'

export function ModerationActions({
  id,
  status,
  expectedUpdatedAt,
  language,
}: {
  id: number
  status: Status
  expectedUpdatedAt: string
  language: Locale
}) {
  const t = copy[language]
  const router = useRouter()
  const [state, setState] = useState<State>('idle')
  const submitted = useRef(false)
  const choices: Status[] = status === 'pending' ? ['approved', 'rejected'] : ['pending']

  async function decide(next: Status) {
    // A decision applies to this revision only. Never replay a request with an uncertain outcome.
    if (submitted.current) return
    submitted.current = true
    setState('saving')
    try {
      const response = await fetch(`/api/user-submissions/${id}/moderate`, {
        method: 'POST',
        credentials: 'same-origin',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next, expectedUpdatedAt }),
        signal: AbortSignal.timeout(30_000),
      })
      if (response.status !== 200) {
        setState(response.status === 409 ? 'conflict' : 'error')
        return
      }
      const saved: unknown = await response.json()
      if (!saved || typeof saved !== 'object' || !('accepted' in saved) || saved.accepted !== true) {
        setState('error')
        return
      }
      setState('saved')
      router.refresh()
    } catch {
      setState('error')
    }
  }

  const failed = state === 'error' || state === 'conflict'
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
      {choices.map((next) => (
        <button
          key={next}
          type="button"
          className="btn btn--style-secondary btn--size-small"
          style={{ margin: 0 }}
          disabled={state !== 'idle'}
          onClick={() => void decide(next)}
        >
          {t[next]}
        </button>
      ))}
      {state !== 'idle' && <span role={failed ? 'alert' : 'status'}>{t[state]}</span>}
      {failed && (
        <button
          type="button"
          className="btn btn--style-secondary btn--size-small"
          style={{ margin: 0 }}
          onClick={() => window.location.reload()}
        >
          {t.reload}
        </button>
      )}
    </div>
  )
}

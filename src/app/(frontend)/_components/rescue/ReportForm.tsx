'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import type { Locale } from '@/i18n/config'
import { reportCopy } from '@/i18n/report'
import { handleLimit, messageLimit, reportAction, validHandle, validMessage } from '@/report/fields'
import type { ReportChallenge } from '@/report/turnstile'
import { Button } from '../ui/Button'
import styles from './ReportForm.module.css'

type Props = { locale: Locale; center?: string; challenge: ReportChallenge }
type Result =
  'invalidHandle' | 'invalidMessage' | 'limited' | 'failed' | 'verificationError' | 'sent'

// Load the third-party script only after a deliberate action on this form.
function Turnstile({
  siteKey,
  locale,
  onToken,
}: {
  siteKey: string
  locale: Locale
  onToken: (token: string | null) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const api = window as Window & {
      turnstile?: {
        render: (node: HTMLElement, options: Record<string, unknown>) => string
        remove: (id: string) => void
      }
    }
    let active = true
    let id: string | undefined
    const script = document.createElement('script')
    const fail = () => {
      if (active) onToken(null)
    }
    const render = () => {
      if (!active || !container.current) return
      if (!api.turnstile) return fail()
      try {
        id = api.turnstile.render(container.current, {
          sitekey: siteKey,
          language: locale,
          size: 'compact',
          action: reportAction,
          'response-field': false,
          callback: (token: string) => active && onToken(token),
          'error-callback': fail,
          'expired-callback': fail,
          'timeout-callback': fail,
        })
      } catch {
        fail()
      }
    }
    if (api.turnstile) render()
    else {
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      script.async = true
      script.onload = render
      script.onerror = fail
      document.head.appendChild(script)
    }
    return () => {
      active = false
      if (id) api.turnstile?.remove(id)
      script.remove()
    }
  }, [siteKey, locale, onToken])
  return <div ref={container} />
}

export function ReportForm({ locale, center, challenge }: Props) {
  const c = reportCopy[locale]
  const [type, setType] = useState('correction')
  const [result, setResult] = useState<Result>()
  const [sending, setSending] = useState(false)
  // undefined = not requested, empty = loading, null = failed, otherwise a single-use token
  const [token, setToken] = useState<string | null>()
  const related = type === 'new_center' ? undefined : center
  const needToken = challenge.mode === 'turnstile'

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending || (needToken && !token)) return
    const form = event.currentTarget
    const data = new FormData(form)
    const message = String(data.get('message') ?? '').trim()
    const nick = String(data.get('nick') ?? '').trim()
    if (!validMessage(message)) {
      setResult('invalidMessage')
      form.querySelector('textarea')?.focus()
      return
    }
    if (!validHandle(nick)) {
      setResult('invalidHandle')
      form.querySelector('input')?.focus()
      return
    }
    setResult(undefined)
    setSending(true)
    try {
      const response = await fetch('/api/user-submissions/submit', {
        method: 'POST',
        credentials: 'omit',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ submissionType: type, message, nick, center: related, token }),
        signal: AbortSignal.timeout(20_000),
      })
      if (response.status === 201 && (await response.json()).accepted === true) setResult('sent')
      else if (response.status === 429) setResult('limited')
      else if (response.status === 403) setResult('verificationError')
      else setResult('failed')
    } catch {
      setResult('failed')
    } finally {
      setToken(undefined)
      setSending(false)
    }
  }

  return (
    <form method="post" className="mt-4 max-w-xl space-y-4" onSubmit={onSubmit}>
      <p className="rounded-card border border-border-cool bg-surface-info px-4 py-3 text-text">
        {c.urgent}{' '}
        <Link href={`/${locale}/what-to-do`} className="underline underline-offset-2">
          {c.advice}
        </Link>
        .
      </p>
      <p className="text-sm">{c.privacy}</p>
      {challenge.mode === 'unavailable' ? (
        <p role="alert" className={styles.error}>
          {c.unavailable}
        </p>
      ) : result === 'sent' ? (
        <p role="status" className="rounded-card bg-surface-info px-4 py-3">
          {c.sent}
        </p>
      ) : (
        <fieldset className="min-w-0 space-y-4" disabled={sending} aria-busy={sending}>
          <label className="block font-medium">
            {c.type}
            <select
              className={styles.field}
              name="submissionType"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              <option value="correction">{c.correction}</option>
              <option value="new_center">{c.new_center}</option>
              <option value="report">{c.report}</option>
            </select>
          </label>
          {related && (
            <p className="break-all text-sm">
              {c.related}{' '}
              <Link
                href={`/${locale}/rescue-centers/${related}`}
                className="underline underline-offset-2"
              >
                {related}
              </Link>
            </p>
          )}
          <div>
            <label htmlFor="report-message" className="font-medium">
              {c.message}
            </label>
            <p className="text-sm" id="report-hint">
              {type === 'new_center'
                ? c.newCenterHint
                : type === 'report'
                  ? c.reportHint
                  : c.correctionHint}{' '}
              {c.avoid}
            </p>
            <textarea
              id="report-message"
              name="message"
              required
              rows={5}
              maxLength={messageLimit}
              aria-describedby="report-hint"
              aria-invalid={result === 'invalidMessage'}
              className={styles.field}
            />
          </div>
          <div>
            <label htmlFor="report-nick" className="font-medium">
              {c.nick}
            </label>
            <input
              id="report-nick"
              name="nick"
              type="text"
              autoComplete="off"
              maxLength={handleLimit}
              aria-describedby="report-nick-hint"
              aria-invalid={result === 'invalidHandle'}
              className={styles.field}
            />
            <p className="mt-1 text-sm" id="report-nick-hint">
              {c.nickHint}
            </p>
          </div>
          {challenge.mode === 'turnstile' && (
            <div className="space-y-2">
              <p className="text-sm">{c.verifyHint}</p>
              {token == null ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setToken('')
                    setResult(undefined)
                  }}
                >
                  {c.verify}
                </Button>
              ) : (
                <Turnstile siteKey={challenge.siteKey} locale={locale} onToken={setToken} />
              )}
              {token === '' && <p role="status">{c.verifying}</p>}
              {token === null && (
                <p role="alert" className={styles.error}>
                  {c.verificationError}
                </p>
              )}
            </div>
          )}
          {result && (
            <p role="alert" className={styles.error}>
              {c[result]}
            </p>
          )}
          <Button type="submit" disabled={sending || (needToken && !token)}>
            {sending ? c.sending : c.submit}
          </Button>
        </fieldset>
      )}
      <p className="text-sm">
        {c.contactHint}{' '}
        <Link href={`/${locale}/legal-notice`} className="underline underline-offset-2">
          {c.contactLink}
        </Link>
        .
      </p>
    </form>
  )
}

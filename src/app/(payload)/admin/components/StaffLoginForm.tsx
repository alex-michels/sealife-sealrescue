'use client'

import Link from 'next/link'
import { useState, type FormEvent } from 'react'
import { Button, useTranslation } from '@payloadcms/ui'

type Props = { redirect: string; token?: string }

export function StaffLoginForm({ redirect, token }: Props) {
  const { i18n } = useTranslation()
  const ru = i18n.language === 'ru'
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const reset = token !== undefined

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const data = new FormData(form)
    setBusy(true)
    setError(false)
    try {
      const response = await fetch(reset ? '/api/users/reset-password' : '/api/users/login', {
        method: 'POST',
        credentials: 'same-origin',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(reset ? { token } : { email: data.get('email') }),
          password: data.get('password'),
          otp: data.get('otp'),
        }),
      })
      if (response.ok) {
        form.reset()
        window.location.replace(redirect)
        return
      }
    } catch {
      // No response body or credentials in logs or in client-visible errors.
    }
    const input = form.elements.namedItem('otp')
    if (input instanceof HTMLInputElement) {
      input.value = ''
      input.focus()
    }
    setBusy(false)
    setError(true)
  }

  const title = reset
    ? ru
      ? 'Новый пароль'
      : 'Set a new password'
    : ru
      ? 'Вход в Payload'
      : 'Sign in to Payload'
  return (
    <main className="template-minimal">
      <div className="template-minimal__wrap">
        <h1>{title}</h1>
        <form
          className="login__form"
          onSubmit={submit}
          method="post"
          action={reset ? '/api/users/reset-password' : '/api/users/login'}
        >
          {!reset && (
            <div className="field-type text">
              <label className="field-label" htmlFor="staff-email">
                {ru ? 'Электронная почта' : 'Email'}
              </label>
              <input id="staff-email" type="email" name="email" autoComplete="username" required />
            </div>
          )}
          <div className="field-type text">
            <label className="field-label" htmlFor="staff-password">
              {ru ? 'Пароль' : 'Password'}
            </label>
            <input
              id="staff-password"
              type="password"
              name="password"
              autoComplete={reset ? 'new-password' : 'current-password'}
              required
            />
          </div>
          <div className="field-type text">
            <label className="field-label" htmlFor="staff-code">
              {ru ? 'Код из приложения (6 цифр)' : 'Authenticator code (6 digits)'}
            </label>
            <input
              id="staff-code"
              name="otp"
              type="text"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              autoComplete="one-time-code"
              required
            />
          </div>
          {error && (
            <p role="alert">
              {ru
                ? 'Вход не выполнен. Проверьте данные и используйте новый код.'
                : 'Sign-in failed. Check your details and use a fresh code.'}
            </p>
          )}
          <Button type="submit" disabled={busy}>
            {title}
          </Button>
        </form>
        {!reset && (
          <Link href="/admin/forgot">{ru ? 'Забыли пароль?' : 'Forgot your password?'}</Link>
        )}
      </div>
    </main>
  )
}

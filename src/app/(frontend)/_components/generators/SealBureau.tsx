'use client'

import { useState, useSyncExternalStore } from 'react'
import {
  dailyReading,
  phraseLimit,
  sealSpeak,
  stations,
  type Station,
} from '@/content/sealGenerators'
import type { Locale } from '@/i18n/config'
import { Button } from '../ui/Button'
import { SealMascot } from '../ui/SealMascot'

const labels = {
  en: {
    tools: 'Seal generators',
    offline: 'Turn on JavaScript to change your picks, translate a phrase or share a result.',
    title: 'Seal translator',
    phrase: 'Your phrase',
    sample: 'Hello, friend! Time for lunch?',
    hint: 'Leave out private details. Your phrase stays here until you copy or share the result.',
    tryIt: 'Try the example',
    translate: 'Translate',
    waiting: 'Your message in Seal will appear here.',
    copy: 'Copy',
    copied: 'Copied.',
    share: 'Share',
    manual: 'Select the result and copy it manually.',
    unavailable: 'Sharing is unavailable. Use Copy instead.',
  },
  ru: {
    tools: 'Тюленьи генераторы',
    offline: 'Включи JavaScript, чтобы менять варианты, переводить фразы и делиться результатом.',
    title: 'Тюлений переводчик',
    phrase: 'Твоя фраза',
    sample: 'Привет, друг! Пойдём обедать?',
    hint: 'Без личных данных. Фраза остаётся здесь, пока ты не скопируешь результат или не поделишься им.',
    tryIt: 'Взять пример',
    translate: 'Перевести',
    waiting: 'Здесь появится твоя фраза на тюленьем языке.',
    copy: 'Копировать',
    copied: 'Скопировано.',
    share: 'Поделиться',
    manual: 'Выдели результат и скопируй его вручную.',
    unavailable: 'Отправка недоступна. Скопируй результат.',
  },
}

const field =
  'mt-2 block min-h-11 w-full rounded-2xl border border-primary bg-surface px-3 py-2 text-base text-text'

function Send({ locale, text }: { locale: Locale; text: string }) {
  const t = labels[locale]
  const [notice, setNotice] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setNotice(t.copied)
    } catch {
      setNotice(t.manual)
    }
  }

  async function share() {
    setNotice('')
    try {
      await navigator.share({ text })
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setNotice(t.unavailable)
    }
  }

  return (
    <div className="mt-4">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="ghost" onClick={copy}>
          {t.copy}
        </Button>
        <Button type="button" variant="ghost" onClick={share}>
          {t.share}
        </Button>
      </div>
      <p role="status" className="mt-1 min-h-5 text-sm text-primary">
        {notice}
      </p>
    </div>
  )
}

function Constellation() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="56"
      height="56"
      viewBox="0 0 56 56"
      className="shrink-0 text-heading"
    >
      <path
        d="M5 31 16 15 31 20 47 7 42 29 24 42 5 31Z"
        className="fill-none stroke-current"
        strokeWidth="1.5"
        strokeDasharray="3 2"
      />
      <path d="M5 31 24 42 42 29" className="fill-none stroke-current" strokeWidth="2" />
      <g fill="currentColor">
        <circle cx="5" cy="31" r="3" />
        <circle cx="16" cy="15" r="3" />
        <circle cx="31" cy="20" r="3" />
        <circle cx="42" cy="29" r="3" />
        <circle cx="24" cy="42" r="4" />
      </g>
      <path className="fill-accent" d="M47 0 49 5 55 7 49 9 47 15 45 9 39 7 45 5Z" />
    </svg>
  )
}

type DailyProps = { locale: Locale; day: number }

function DailyCard({ locale, day, station }: DailyProps & { station: Station }) {
  const [choice, setChoice] = useState(0)
  const data = stations[station][locale]
  const result = dailyReading(station, locale, day, choice)
  return (
    <section
      aria-labelledby={station}
      className="flex min-w-0 flex-col rounded-card border border-border bg-surface px-4 pt-5 pb-2 sm:px-6"
    >
      <div className="mb-5 flex items-center justify-between gap-3">
        <h2 id={station} className="text-lg text-heading sm:text-xl">
          {data.title}
        </h2>
        {station === 'seal' ? <SealMascot size={56} className="shrink-0" /> : <Constellation />}
      </div>
      <label className="mt-auto">
        {data.prompt}
        <select
          className={field}
          value={choice}
          onChange={(event) => setChoice(event.currentTarget.selectedIndex)}
        >
          {data.choices.map((option, i) => (
            <option value={i} key={option}>
              {option}
            </option>
          ))}
        </select>
      </label>
      <p
        aria-live="polite"
        aria-atomic="true"
        className="mt-4 min-h-28 rounded-2xl bg-surface-info p-4 text-lg font-medium"
      >
        {result}
      </p>
      <Send key={result} locale={locale} text={result} />
    </section>
  )
}

function Translator({ locale }: { locale: Locale }) {
  const t = labels[locale]
  const [phrase, setPhrase] = useState('')
  const [result, setResult] = useState('')
  function edit(value: string) {
    setPhrase(value)
    setResult('')
  }

  return (
    <section
      aria-labelledby="translator"
      className="mt-5 rounded-card border border-border-cool bg-surface-info p-4 sm:p-6"
    >
      <h2 id="translator" className="mb-4 text-lg text-heading sm:text-xl">
        {t.title}
      </h2>
      <div className="grid gap-5 md:grid-cols-2">
        {/* No form, action or name. Even with JS off, Enter cannot send the phrase. */}
        <div className="min-w-0">
          <div className="flex justify-between gap-2">
            <label htmlFor="phrase">{t.phrase}</label>
            <span className="font-mono text-sm">
              {phrase.length} / {phraseLimit}
            </span>
          </div>
          <textarea
            id="phrase"
            aria-describedby="phrase-hint"
            className={field}
            rows={3}
            maxLength={phraseLimit}
            placeholder={t.sample}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={phrase}
            onChange={(event) => edit(event.currentTarget.value)}
          />
          <p id="phrase-hint" className="mt-2 text-sm">
            {t.hint}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={!phrase.trim()}
              onClick={() => setResult(sealSpeak(locale, phrase))}
            >
              {t.translate}
            </Button>
            <Button type="button" variant="ghost" onClick={() => edit(t.sample)}>
              {t.tryIt}
            </Button>
          </div>
        </div>
        <div className="min-w-0 rounded-2xl bg-surface p-4">
          <p
            aria-live="polite"
            aria-atomic="true"
            dir="auto"
            className="whitespace-pre-wrap text-lg font-medium"
          >
            {result || t.waiting}
          </p>
          {result && <Send key={result} locale={locale} text={result} />}
        </div>
      </div>
    </section>
  )
}

// Keep the server-rendered readings visible without offering buttons that cannot work yet.
const subscribe = () => () => {}
export function SealBureau({ locale, day }: DailyProps) {
  const interactive = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  )
  return (
    <fieldset disabled={!interactive} className="mt-7 min-w-0">
      <legend className="sr-only">{labels[locale].tools}</legend>
      <div className="grid gap-5 md:grid-cols-2">
        <DailyCard locale={locale} day={day} station="seal" />
        <DailyCard locale={locale} day={day} station="stars" />
      </div>
      <Translator locale={locale} />
      {!interactive && (
        <p className="mt-4 rounded-card bg-surface-info p-4">{labels[locale].offline}</p>
      )}
    </fieldset>
  )
}

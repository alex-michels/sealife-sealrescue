'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { buttonClasses } from '@/app/(frontend)/_components/ui/Button'
import type { Locale } from '@/i18n/config'
import type { SiteId } from '@/site/config'
import type { SearchResponse } from '@/search/public'

const copy = {
  ru: {
    media: 'Тема, вид или название',
    rescue: 'Центр, страна или регион',
    hint: 'От 2 до 70 символов. Используйте слова без цифр и не указывайте личные данные. Запрос отправляется на этот сайт только при поиске.',
    submit: 'Найти',
    loading: 'Ищем…',
    invalid: 'Вводите буквы, пробелы, апострофы и дефисы.',
    busy: 'Слишком много запросов. Повторите через минуту.',
    error: 'Поиск сейчас недоступен. Попробуйте позже или откройте нужный раздел из меню.',
    empty: 'Ничего не нашли. Попробуйте другое слово.',
    none: 'На этой странице нет доступных результатов.',
    page: 'Страница',
    prev: 'Предыдущая',
    next: 'Следующая',
    items: 'Результаты поиска',
    kind: {
      section: 'Раздел',
      content: 'Материал',
      games: 'Игра',
      quizzes: 'Квиз',
      species: 'Вид',
      'rescue-centers': 'Центр',
    },
  },
  en: {
    media: 'Topic, species or title',
    rescue: 'Center, country or region',
    hint: 'Use 2 to 70 characters. Enter words without numbers or personal details. Your query goes to this site only when you search.',
    submit: 'Search',
    loading: 'Searching…',
    invalid: 'Use letters, spaces, apostrophes and hyphens.',
    busy: 'Too many searches. Please try again in a minute.',
    error: 'Search is unavailable. Try again later or browse the sections in the menu.',
    empty: 'No results. Try a different word.',
    none: 'There are no available results on this page.',
    page: 'Page',
    prev: 'Previous',
    next: 'Next',
    items: 'Search results',
    kind: {
      section: 'Section',
      content: 'Story',
      games: 'Game',
      quizzes: 'Quiz',
      species: 'Species',
      'rescue-centers': 'Center',
    },
  },
}

export function SearchForm({ site, locale }: { site: SiteId; locale: Locale }) {
  const strings = copy[locale]
  const input = useRef<HTMLInputElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const pending = useRef(false)
  const [state, setState] = useState<'ready' | 'loading' | 'busy' | 'invalid' | 'error'>('ready')
  const [answer, setAnswer] = useState<{
    data: SearchResponse
    query: string
    page: number
  } | null>(null)
  const button = buttonClasses('primary')
  const loading = state === 'loading'
  useEffect(() => {
    if (answer && state === 'ready') heading.current?.focus()
  }, [answer, state])

  async function run(query: string, page: number) {
    if (pending.current) return
    pending.current = true
    setState('loading')
    try {
      const response = await fetch('/api/site-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'error',
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        body: JSON.stringify({ site, locale, q: query, page }),
        signal: AbortSignal.timeout(10000),
      })
      if (!response.ok) {
        setState(response.status === 429 ? 'busy' : response.status === 400 ? 'invalid' : 'error')
        return
      }
      const data: SearchResponse = await response.json()
      setAnswer({ data, query, page })
      setState('ready')
    } catch {
      setState('error')
    } finally {
      pending.current = false
    }
  }
  return (
    <div className="mt-6">
      <form
        role="search"
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault()
          if (input.current) void run(input.current.value.trim(), 1)
        }}
      >
        <label className="font-semibold" htmlFor="search-text">
          {site === 'sealife' ? strings.media : strings.rescue}
        </label>
        <p id="search-hint" className="my-2 text-sm text-muted">
          {strings.hint}
        </p>
        <div className="flex flex-wrap gap-3">
          <input
            ref={input}
            disabled={loading}
            id="search-text"
            aria-describedby="search-hint"
            type="search"
            minLength={2}
            maxLength={70}
            required
            className="min-h-11 min-w-0 grow rounded-btn border border-primary bg-surface px-3"
            autoComplete="off"
            spellCheck={false}
            onChange={() => {
              setAnswer(null)
              setState('ready')
            }}
          />
          <button type="submit" className={button} disabled={loading}>
            {strings.submit}
          </button>
        </div>
      </form>
      <p role="status" className="mt-4">
        {state === 'ready' ? '' : strings[state]}
      </p>
      {answer && state === 'ready' && (
        <section aria-labelledby="results-heading">
          <h2 className="text-xl" id="results-heading" tabIndex={-1} ref={heading}>
            {strings.items} · {strings.page} {answer.page}
          </h2>
          {answer.data.results.length ? (
            <ul className="mt-4 grid gap-3">
              {answer.data.results.map((item) => (
                <li key={item.href}>
                  <span className="block text-sm text-muted">{strings.kind[item.kind]}</span>
                  <Link
                    className="inline-flex min-h-8 max-w-full items-center wrap-anywhere text-link underline underline-offset-2"
                    href={item.href}
                    prefetch={false}
                  >
                    {item.title}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2">
              {answer.page === 1 && !answer.data.more ? strings.empty : strings.none}
            </p>
          )}
          <div className="mt-6 flex flex-wrap gap-3">
            {answer.page > 1 && (
              <button
                type="button"
                className={button}
                onClick={() => void run(answer.query, answer.page - 1)}
              >
                {strings.prev}
              </button>
            )}
            {answer.data.more && (
              <button
                type="button"
                className={button}
                onClick={() => void run(answer.query, answer.page + 1)}
              >
                {strings.next}
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  )
}

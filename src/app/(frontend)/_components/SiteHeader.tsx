import Link from 'next/link'
import { chromeLocale, type Locale, type RouteLocale } from '@/i18n/config'
import { sites, type SiteId } from '@/site/config'
import { LanguageSwitcher } from './LanguageSwitcher'
import { searchEnabled } from '@/search/client'
import { SectionNav } from './SectionNav'
import { SealMascot } from './ui/SealMascot'

/**
 * Header на КАЖДОЙ публичной странице (DESIGN_BRIEF §4a): кликабельный вордмарк —
 * ссылка на главную текущей локали, чтобы домой можно было вернуться с любой
 * страницы (включая legal). Переключатель языка и навигация по разделам видны
 * на всех локалях (RU/EN).
 *
 * На legal-only локали (de — немецкий Impressum) контента нет, поэтому вордмарк,
 * навигация и «домой» рендерятся на фолбэке (en): вести с /de/legal-notice на
 * несуществующую /de-главную нельзя.
 */
const HOME_LABEL: Record<Locale, string> = {
  ru: 'На главную',
  en: 'Home',
}

export function SiteHeader({ site, lang }: { site: SiteId; lang: RouteLocale }) {
  const config = sites[site]
  const chrome = chromeLocale(lang)

  return (
    <header lang={chrome} className="border-b border-border">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-3 sm:gap-4 sm:px-5">
        <Link
          href={`/${chrome}`}
          aria-label={`${config.brand[chrome]} — ${HOME_LABEL[chrome]}`}
          className="inline-flex min-h-11 min-w-0 items-center gap-1 text-sm sm:gap-2 sm:text-lg"
        >
          {/* Общий иконочный логотип обоих сайтов; в header он статичный (без анимации). */}
          <SealMascot size={32} className="shrink-0" />
          <span className="wordmark">{config.brand[chrome]}</span>
        </Link>
        {searchEnabled() ? (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            <Link
              href={'/' + chrome + '/search'}
              prefetch={false}
              aria-label={chrome === 'ru' ? 'Поиск по сайту' : 'Search this site'}
              className="inline-flex min-h-11 min-w-8 items-center justify-center gap-1 text-link hover:underline"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="10" cy="10" r="7" />
                <path d="m15 15 6 6" />
              </svg>
              <span className="hidden sm:inline">{chrome === 'ru' ? 'Поиск' : 'Search'}</span>
            </Link>
            <LanguageSwitcher current={lang} />
          </div>
        ) : (
          <LanguageSwitcher current={lang} />
        )}
      </div>
      <SectionNav site={site} locale={chrome} />
    </header>
  )
}

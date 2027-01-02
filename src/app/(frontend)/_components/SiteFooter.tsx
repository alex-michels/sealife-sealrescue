import Link from 'next/link'
import { chromeLocale, type RouteLocale } from '@/i18n/config'
import { t } from '@/i18n/ui'
import { legalNav, legalHref } from '@/site/legal'
import { LanguageSwitcher } from './LanguageSwitcher'

/**
 * Тонкий, но полноценный футер (§4a/§10): legal-ссылки на языке страницы +
 * cookie settings (= ссылка «Cookies») + переключатель языка.
 *
 * Legal-ссылки показываем на языке текущей страницы (`legalNav[lang]`): на RU/EN — свои
 * подписи, на legal-only локали de — «Impressum»/«Datenschutz». Свитчер (RU/EN) виден везде.
 */
export function SiteFooter({ lang }: { lang: RouteLocale }) {
  const chrome = chromeLocale(lang)
  return (
    <footer lang={chrome} className="mt-16 border-t border-border">
      <div className="mx-auto flex max-w-5xl flex-col gap-4 px-5 py-8">
        <nav
          aria-label={t(chrome, 'legalNavigation')}
          className="flex flex-wrap gap-x-5 gap-y-2 text-sm"
        >
          {legalNav[lang].map((item) => (
            <Link
              key={item.slug}
              lang={lang}
              href={legalHref(lang, item.slug)}
              className="inline-flex min-h-6 items-center text-muted hover:text-link"
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex flex-wrap items-center justify-between gap-4 text-sm text-muted">
          <span className="font-mono text-xs">© {new Date().getFullYear()}</span>
          <LanguageSwitcher current={lang} placement="up" />
        </div>
      </div>
    </footer>
  )
}

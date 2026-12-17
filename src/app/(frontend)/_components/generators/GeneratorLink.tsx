import Link from 'next/link'
import type { Locale } from '@/i18n/config'

export function GeneratorLink({ locale }: { locale: Locale }) {
  const ru = locale === 'ru'
  return (
    <Link
      href={`/${locale}/generators`}
      className="mt-6 flex min-h-11 items-center gap-3 rounded-card border border-border-cool bg-surface-info px-4 py-3 text-link hover:underline"
    >
      <span className="flex flex-1 flex-wrap items-baseline gap-x-3 gap-y-1">
        <strong>{ru ? 'Тюль-бюро' : 'Seal Bureau'}</strong>
        <span>{ru ? 'Какой ты тюлень сегодня?' : 'Which seal are you today?'}</span>
      </span>
      <span aria-hidden="true">→</span>
    </Link>
  )
}

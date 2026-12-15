import Link from 'next/link'
import { doKeys, neverKeys, signKeys } from '@/rescue/guidanceFields'
import { GuidanceSources } from '@/app/(frontend)/_components/rescue/GuidanceSources'
import { readGuidance } from '@/rescue/readGuidance'
import {
  requireSection,
  sectionMetadata,
  type RouteParams,
} from '@/app/(frontend)/_components/sections/section'
import { SectionShell } from '@/app/(frontend)/_components/sections/SectionShell'
import { buttonClasses } from '@/app/(frontend)/_components/ui/Button'

const SLUG = 'what-to-do'

export function generateMetadata({ params }: { params: RouteParams }) {
  return sectionMetadata(params, SLUG)
}

export default async function WhatToDoPage({ params }: { params: RouteParams }) {
  const { locale, section } = await requireSection(params, SLUG)
  const { field } = await readGuidance(locale)
  return (
    <SectionShell
      locale={locale}
      title={section.title[locale]}
      intro={section.intro[locale]}
      narrow
    >
      {/* Главное сообщение страницы. Стоит первым и выделено: если читатель уйдёт после
          первого абзаца, он должен унести именно это. */}
      <p className="rounded-card border border-border-cool bg-surface-info p-4 text-lg">
        {field('rescueNormal')}
      </p>

      <h2 className="mt-8 text-2xl">{field('rescueDoTitle')}</h2>
      <ol className="mt-3 space-y-2">
        {doKeys.map((key, i) => (
          <li key={key} className="flex gap-3">
            <span className="font-mono text-sm text-muted">{i + 1}.</span>
            <span>{field(key)}</span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm text-muted">{field('rescueDistance')}</p>

      <h2 className="mt-8 text-2xl text-critical">{field('rescueNeverTitle')}</h2>
      <ul className="mt-3 space-y-2">
        {neverKeys.map((key) => (
          <li key={key} className="flex gap-3">
            {/* Значок декоративный: смысл несёт сам текст пункта и заголовок блока —
                цвет и иконка не единственные носители смысла (WCAG 2.2 AA). */}
            <span aria-hidden="true" className="text-critical">
              ✕
            </span>
            <span>{field(key)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 rounded-card border border-border bg-surface-warm p-3 text-sm">
        {field('rescueBite')}
      </p>

      <h2 className="mt-8 text-2xl">{field('rescueSignsTitle')}</h2>
      <ul className="mt-3 list-disc space-y-1 pl-5">
        {signKeys.map((key) => (
          <li key={key}>{field(key)}</li>
        ))}
      </ul>

      <div className="mt-8 flex flex-wrap gap-2">
        <Link href={`/${locale}/rescue-centers`} className={buttonClasses('critical', 'lg')}>
          {field('rescueCta')}
        </Link>
        <Link href={`/${locale}/rescue-quest`} className={buttonClasses('ghost', 'lg')}>
          {field('questCta')}
        </Link>
      </div>
      <GuidanceSources locale={locale} />
    </SectionShell>
  )
}

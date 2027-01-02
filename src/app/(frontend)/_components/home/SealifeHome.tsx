import Link from 'next/link'
import { printStore, printPath } from '@/support/printStore'
import { projectSupport } from '@/support/channels'
import type { ReactNode } from 'react'
import type { Locale } from '@/i18n/config'
import { sites } from '@/site/config'
import { t } from '@/i18n/ui'
import { BadgePocket, BadgeTrail, BeachMark } from './BadgeTrail'
import { CoastalDivider } from './CoastalDivider'
import { AiBadge } from '../content/AiBadge'
import { Card } from '../ui/Card'
import { Cover } from '../content/Cover'
import { EqualCardGrid } from '../ui/EqualCardGrid'
import { WhiskerDivider } from '../ui/WhiskerDivider'
import { SealMascot } from '../ui/SealMascot'
import { CrossLink } from '../content/CrossLink'
import type { ResolvedSection } from '@/site/sectionContent'

/**
 * Главная sealife — медиа-хаб, игривый тон (**M1-T05**).
 *
 * Порядок полос буквально повторяет приоритет из `docs/DESIGN_BRIEF.md` §6a:
 *
 *  1. hero: маскот + кинетичный вордмарк (класс `.kinetic-wordmark`, hero-only) + tagline;
 *  2. bento «Сегодня» — слоты 2–7 §6a (факт / квиз / мем / игра / новость / тюленепедия);
 *  3. хаб всех разделов;
 *  4. лента «Свежее»;
 *  5. cross-link на sealrescue — слот 8.
 *
 * ## Почему bento и хаб разделов — РАЗНЫЕ полосы, а не одна
 * Bento — это объявленная иерархия §6a, и `articles` в ней нет вовсе. Если растворить хаб в bento,
 * из главной пропадёт вход в статьи. Плюс хаб — единственное место, куда доезжают admin-overrides
 * (M1-T27), и он гарантированно непуст: разделы приходят из кода, а не из базы.
 *
 * ## Что приходит слотами, а не читается здесь
 * `bento` и `feed` — async-компоненты, каждый под своим `<Suspense>` в `page.tsx`: hero и хаб
 * отдаются сразу, не дожидаясь Payload (M0-T19). `sections` приходят пропсом уже с overrides —
 * читать `sectionsForSite()` здесь нельзя, это буквальный откат CR-11.
 */
export function SealifeHome({
  locale,
  sections,
  bento,
  feed,
}: {
  locale: Locale
  sections: ResolvedSection[]
  bento: ReactNode
  feed: ReactNode
}) {
  const site = sites.sealife
  return (
    <BadgeTrail
      key={locale}
      locale={locale}
      provenance={
        <AiBadge locale={locale} provenance={{ aiAssisted: true, aiTranslated: locale === 'ru' }} />
      }
    >
      <section className="dapple rounded-card px-3 py-12 sm:px-6">
        <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
          {/* Анимированный маскот рядом с вордмарком (моргает / показывает язык) — только sealife (§5). */}
          <BeachMark spot="seal">
            <SealMascot size={104} animated />
          </BeachMark>
          <div className="@container w-full min-w-0">
            {/*
              Кинетичный вордмарк: один проход блика по глифам, дальше покой (globals.css).
              Текстовый узел ОДИН и равен вордмарку — на этом держится контракт главной
              (`frontend.e2e.spec.ts`: ровно один h1 с текстом `sites.sealife.brand[locale]`).
            */}
            <h1 className="kinetic-wordmark">{site.brand[locale]}</h1>
            <p className="mt-4 max-w-2xl text-xl text-muted">{site.tagline[locale]}</p>
          </div>
        </div>
      </section>
      <BadgePocket spot="seal" />

      <WhiskerDivider className="my-6" />

      {/* Слоты 2–7 §6a. Сама сетка и состояния плиток — BentoToday / src/content/bento.ts. */}
      <h2 className="mb-5 text-2xl">{t(locale, 'bentoToday')}</h2>
      {bento}

      <CoastalDivider spot="sail" />

      {/*
        Хаб разделов — вход во ВСЕ разделы, включая те, которых нет в §6a (articles).
        Обложка карточки — опциональный admin-override (M1-T27); без неё карточка текстовая.
        Заголовок намеренно «Все разделы», а не «Разделы»: этим именем уже назван landmark
        навигации в хедере, и второе такое же имя путало бы навигацию по скринридеру.
      */}
      <h2 className="mb-5 text-2xl">{t(locale, 'sectionsAll')}</h2>
      <EqualCardGrid>
        {sections.map((s) => (
          <li key={s.slug}>
            <Link href={`/${locale}/${s.slug}`} className="block h-full">
              <Card className="h-full overflow-hidden transition-transform motion-safe:hover:-translate-y-0.5">
                {s.cover && <Cover image={s.cover} className="-mx-6 -mt-6 mb-4" />}
                <h3 className="text-xl">{s.label[locale]}</h3>
                <p className="mt-2 text-muted">{s.intro[locale]}</p>
              </Card>
            </Link>
          </li>
        ))}
      </EqualCardGrid>

      <CoastalDivider spot="light" />

      <h2 className="mb-5 text-2xl">{t(locale, 'latest')}</h2>
      {feed}

      {printStore() && (
        <div className="my-8">
          <Link
            className="inline-flex min-h-8 items-center text-link underline underline-offset-2"
            prefetch={false}
            href={'/' + locale + printPath}
          >
            {locale === 'ru' ? 'Реклама · Сумка «Окно в море»' : 'Advertisement · Tide window tote'}
          </Link>
        </div>
      )}

      {projectSupport().enabled && (
        <div className="my-8">
          <Link
            className="inline-flex min-h-8 items-center text-link underline underline-offset-2"
            href={'/' + locale + '/support'}
          >
            {locale === 'ru' ? 'Поддержать проект' : 'Support the project'}
          </Link>
        </div>
      )}

      {/* Слот 8 §6a. Единственный блок страницы на тёплой паре sandbank + critical (M1-T04). */}
      <CrossLink locale={locale} variant="emergency" />
    </BadgeTrail>
  )
}

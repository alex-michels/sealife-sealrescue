import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { AiBadge } from '@/app/(frontend)/_components/content/AiBadge'
import { PageShell } from '@/app/(frontend)/_components/content/PageShell'
import { gameFrames } from '@/games/reviewedFrame'
import { buildAlternates } from '@/i18n/alternates'
import { isLocale } from '@/i18n/config'
import { sites } from '@/site/config'
import { socialMetadata } from '@/site/social'

const copy = {
  en: {
    title: 'Quiet Cove',
    description:
      'Make room for nine sea lions. Choose the next project and watch your little colony grow with the tide.',
    rules:
      'Quiet builds up on its own. Each upgrade adds a resting spot. The path earns more quiet, the lookout brings the next visitor sooner, and signs boost both manual help and the ebb tide bonus.',
    controls:
      'Use Tab and Enter or tap a project. Escape pauses the game. Your cove resets when you leave.',
  },
  ru: {
    title: 'Тихая бухта',
    description:
      'Обустраивай берег для девяти сивучей. Выбирай, что построить, и смотри, как с приливами растёт лежбище.',
    rules:
      'Тишина копится сама. Каждое улучшение добавляет место для отдыха. Тропа приносит больше тишины, со смотровой гости появляются быстрее, а указатели дают бонус за помощь и во время отлива.',
    controls:
      'Нажимай кнопки мышью, пальцем или с помощью Tab и Enter. Escape ставит игру на паузу. Когда уйдёшь со страницы, бухта опустеет.',
  },
}

type Props = { params: Promise<{ site: string; locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site, locale } = await params
  if (site !== 'sealife' || !isLocale(locale)) return {}
  const { title, description } = copy[locale]
  const path = '/quiet-cove'
  return {
    title,
    description,
    alternates: buildAlternates(path, locale, sites[site]),
    ...socialMetadata({ site, locale, title, description, path }),
  }
}

export default async function Cove({ params }: Props) {
  const { site, locale } = await params
  const frame = gameFrames.get('quiet-cove')
  if (site !== 'sealife' || !isLocale(locale) || !frame) notFound()
  const { title, description, rules, controls } = copy[locale]
  return (
    <PageShell locale={locale} title={title} intro={description}>
      <iframe
        className="mt-5 block h-[max(46rem,81vw)] max-h-[58rem] w-full rounded-card border border-border bg-surface-info"
        loading="lazy"
        title={title}
        src={`${frame}?lang=${locale}`}
      />
      <section
        aria-label={locale === 'en' ? 'How to play' : 'Как играть'}
        className="mt-6 max-w-2xl space-y-3"
      >
        <p>{rules}</p>
        <p>{controls}</p>
        <AiBadge locale={locale} provenance={{ aiAssisted: true, aiTranslated: locale === 'ru' }} />
      </section>
    </PageShell>
  )
}

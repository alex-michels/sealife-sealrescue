import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'

import { isLocale } from '@/i18n/config'
import { isSite, sites } from '@/site/config'
import { buildAlternates } from '@/i18n/alternates'
import { getSection } from '@/site/sections'
import { socialMetadata } from '@/site/social'
import { publicCard } from '@/site/shareCardPath'
import { findGameBySlug, gameLocales } from '@/app/(frontend)/_components/content/getGames'
import { AiBadge } from '@/app/(frontend)/_components/content/AiBadge'
import { Cover } from '@/app/(frontend)/_components/content/Cover'
import { friendScore } from '../../../../../../../public/games/seal-hunt-v1/core/hunt.js'
import { reviewedFrame } from '@/games/reviewedFrame'
import { HunterPlayer } from './HunterPlayer'

type SlugParams = Promise<{ site: string; locale: string; slug: string }>
const SLUG = 'games'

export async function generateMetadata({ params }: { params: SlugParams }): Promise<Metadata> {
  const { site, locale, slug } = await params
  if (!isSite(site) || !isLocale(locale) || !getSection(site, SLUG)) return {}
  const game = await findGameBySlug(locale, slug)
  if (!game) return {}
  return {
    title: game.title,
    description: game.excerpt || undefined,
    ...socialMetadata({
      site,
      locale,
      title: game.title,
      description: game.excerpt,
      path: `/${SLUG}/${slug}`,
      card: publicCard(locale, 'games', game),
    }),
    alternates: buildAlternates(`/${SLUG}/${slug}`, locale, sites[site], await gameLocales(slug)),
  }
}

export default async function GameDetail({
  params,
  searchParams,
}: {
  params: SlugParams
  searchParams: Promise<{ s?: string | string[] }>
}) {
  const { site, locale, slug } = await params
  if (!isSite(site) || !isLocale(locale) || !getSection(site, SLUG)) notFound()

  const game = await findGameBySlug(locale, slug)
  if (!game) notFound()

  const frame = reviewedFrame(game.slug, game.embed)
  const cover = game.showCover && (
    <Cover image={game.coverImage} seed={game.coverSeed ?? 0} className="mt-6 rounded-card" />
  )
  const excerpt = game.excerpt && <p className="mt-6 text-muted">{game.excerpt}</p>
  const instructions = game.how && (
    <>
      <h2 className="mt-4 text-xl">
        {{ ru: 'Как играть', en: 'How to play', de: 'So wird gespielt' }[locale]}
      </h2>
      <p className="mt-2 whitespace-pre-line text-muted">{game.how}</p>
    </>
  )

  if (game.slug === 'seal-the-hunter' && frame) {
    const hunter = `${frame}?lang=${locale}&game=${game.slug}`
    const challenge = (await searchParams).s
    const target = typeof challenge === 'string' ? friendScore(challenge) : null
    return (
      <div className="mx-auto max-w-6xl px-3 pt-3 pb-10 sm:px-5">
        <Link
          href={`/${locale}/${SLUG}`}
          className="inline-flex min-h-6 items-center font-mono text-xs text-muted hover:text-link"
        >
          ← {getSection(site, SLUG)!.title[locale]}
        </Link>
        <article>
          {cover}
          <HunterPlayer
            src={target === null ? hunter : `${hunter}&s=${target}`}
            title={game.title}
            locale={locale}
          />
          <AiBadge locale={locale} provenance={game.provenance} />
          {excerpt}
          {instructions}
        </article>
      </div>
    )
  }

  // Играбельный фрейм — главное на странице → даём ему больше места.
  const wide = Boolean(frame)

  return (
    <div className={`mx-auto ${wide ? 'max-w-5xl' : 'max-w-3xl'} px-5 py-10`}>
      <Link
        href={`/${locale}/${SLUG}`}
        className="inline-flex min-h-6 items-center font-mono text-xs text-muted hover:text-link"
      >
        ← {getSection(site, SLUG)!.title[locale]}
      </Link>
      <article>
        <span className="font-mono text-xs uppercase tracking-wide text-muted">
          {{ ru: 'Мини-игра', en: 'Mini-game', de: 'Mini-Spiel' }[locale]}
        </span>
        <h1 className="mt-2 text-4xl">{game.title}</h1>

        {cover}
        <AiBadge locale={locale} provenance={game.provenance} />
        {excerpt}

        {/* Встраиваемая статическая игра из /public, либо canvas-заглушка (DESIGN_BRIEF §13). */}
        {frame ? (
          <iframe
            src={`${frame}?lang=${locale}&game=${game.slug}`}
            title={game.title}
            className="mt-6 block h-[72vh] min-h-[460px] w-full rounded-card border border-border bg-surface-info"
            loading="lazy"
            allow="fullscreen; autoplay"
          />
        ) : (
          <div className="mt-6 flex aspect-[16/9] items-center justify-center rounded-card border border-border bg-surface-info text-sm text-muted">
            {locale==='ru'?'Игра пока недоступна.':'This game is currently unavailable.'}
          </div>
        )}

        {instructions}
      </article>
    </div>
  )
}

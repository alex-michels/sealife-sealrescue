import { cache } from 'react'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import config from '@payload-config'
import type { Metadata } from 'next'

import { isLocale, type Locale } from '@/i18n/config'
import { isSite, sites } from '@/site/config'
import { buildAlternates } from '@/i18n/alternates'
import { translatedWhere, localesWithContent } from '@/i18n/translated'
import { isPreview } from '@/preview/state'
import { contentSite } from '@/content/contentTypes'
import { socialMetadata } from '@/site/social'
import { publicCard } from '@/site/shareCardPath'
import { articleJsonLd } from '@/site/jsonLd'
import { JsonLd } from '@/app/(frontend)/_components/JsonLd'
import { ContentDetail } from '@/app/(frontend)/_components/content/ContentDetail'

/**
 * CR-13: `cache()` дедуплицирует вызов В ПРЕДЕЛАХ ОДНОГО рендера. Next дедуплицирует только
 * `fetch`, а local API Payload — нет, поэтому каждая деталь и каждый раздел ходили в БД дважды:
 * один раз в `generateMetadata`, второй в теле страницы. Это НЕ кэш между запросами — данные
 * по-прежнему свежие на каждый запрос (SSR per-request), просто один запрос не спрашивает дважды.
 */
const getDoc = cache(async function getDoc(locale: Locale, slug: string) {
  const payload = await getPayload({ config })
  // CR-08: в предпросмотре отдаём и черновик. Гейт доступа — в /api/preview (там проверяется
  // сессия сотрудника), сюда draft-режим приходит уже подтверждённым cookie Next.
  const preview = await isPreview()
  const { docs } = await payload.find({
    collection: 'content',
    locale,
    draft: preview,
    // CR-01: без перевода документа в этой локали НЕ существует — 404, а не исходный язык
    // под чужим `<html lang>`. Рендер «с пометкой» здесь неверен: страница осталась бы
    // индексируемой и повторила бы ровно то нарушение инварианта №3, которое мы убираем.
    fallbackLocale: false,
    where: {
      and: [
        // В предпросмотре статус не фильтруем — иначе черновик, ради которого всё и затевалось,
        // не найдётся. Гейт перевода (CR-01) остаётся: показывать русскую страницу английским
        // текстом неверно и в предпросмотре тоже.
        preview
          ? { slug: { equals: slug } }
          : { slug: { equals: slug }, _status: { equals: 'published' } },
        translatedWhere('title'),
      ],
    },
    limit: 1,
    depth: 1,
  })
  return { doc: docs[0] ?? null, preview }
})

/** В каких локалях документ реально существует — для честного hreflang (CR-01). */
async function availableLocales(slug: string): Promise<Locale[]> {
  const payload = await getPayload({ config })
  const map = await localesWithContent(payload, 'content', {
    slug: { equals: slug },
    _status: { equals: 'published' },
  })
  return [...(map.get(slug) ?? [])]
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ site: string; locale: string; slug: string }>
}): Promise<Metadata> {
  const { site, locale, slug } = await params
  if (!isSite(site) || !isLocale(locale) || site !== contentSite) return {}

  const { doc } = await getDoc(locale, slug)
  if (!doc) return {}

  const title = doc.seo?.metaTitle || doc.title
  const description = doc.seo?.metaDescription || doc.excerpt || undefined
  return {
    title,
    description,
    // CR-10: у материала своя карточка в соцсетях. `article` — потому что это и есть статья;
    // соцсети показывают её иначе, чем обычную страницу.
    ...socialMetadata({
      site,
      locale,
      title,
      description,
      path: `/${slug}`,
      type: 'article',
      card: publicCard(locale, 'content', doc),
    }),
    // hreflang перечисляет только те локали, где документ реально есть (CR-01): рекламировать
    // альтернативу, которая отдаёт 404, хуже, чем не рекламировать ничего.
    alternates: buildAlternates(`/${slug}`, locale, sites[site], await availableLocales(slug)),
  }
}

export default async function ContentPage({
  params,
}: {
  params: Promise<{ site: string; locale: string; slug: string }>
}) {
  const { site, locale, slug } = await params
  // CR-02: `content` принадлежит sealife. Без этой проверки каждая статья резолвилась и на
  // sealrescue.info, а canonical строится от запрошенного хоста — то есть один документ
  // самоканонизировался на двух доменах.
  if (!isSite(site) || !isLocale(locale) || site !== contentSite) notFound()

  const { doc, preview } = await getDoc(locale, slug)
  if (!doc) notFound()

  return (
    <>
      {/* M1-T16: разметка совпадает с видимой страницей — дата та же, что в шапке (CR-05). */}
      <JsonLd
        data={articleJsonLd({
          site,
          locale,
          title: doc.title,
          description: doc.excerpt,
          path: `/${slug}`,
          publishedAt: doc.publishedAt,
          updatedAt: doc.updatedAt,
          isNews: doc.type === 'news',
          image: publicCard(locale, 'content', doc)?.url,
        })}
      />
      <ContentDetail doc={doc} locale={locale} preview={preview} />
    </>
  )
}

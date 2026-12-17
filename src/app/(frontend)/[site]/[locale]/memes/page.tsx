import Link from 'next/link'
import { dailyCopy } from '@/daily/copy'
import {
  requireSection,
  sectionMetadata,
  type RouteParams,
  type SearchParams,
} from '@/app/(frontend)/_components/sections/section'
import { PageShell } from '@/app/(frontend)/_components/content/PageShell'
import { TopicFilter } from '@/app/(frontend)/_components/content/TopicFilter'
import { ContentList } from '@/app/(frontend)/_components/content/ContentList'
import {
  findContentByType,
  availableTopics,
  parseTopic,
} from '@/app/(frontend)/_components/content/getContent'
import { Pagination } from '@/app/(frontend)/_components/content/Pagination'
import { parsePage } from '@/content/pagination'

const SLUG = 'memes'

export function generateMetadata({ params }: { params: RouteParams }) {
  return sectionMetadata(params, SLUG)
}

export default async function MemesPage({
  params,
  searchParams,
}: {
  params: RouteParams
  searchParams: SearchParams
}) {
  const { locale, section } = await requireSection(params, SLUG)
  const sp = await searchParams
  const topic = parseTopic(sp.topic)
  const page = parsePage(sp.page)
  // CR-07: страница списка читается страницей; фильтр по теме ушёл в запрос, а чипы тем считаются
  // отдельно — иначе на второй странице набор тем менялся бы.
  const [{ docs, totalPages }, topics] = await Promise.all([
    findContentByType('meme', locale, { page, topic }),
    availableTopics('meme', locale),
  ])
  // Галерея: подпись = title, открывается на каноническом /[slug] (мем-шаблон в ContentDetail).
  const items = docs.map((d) => ({
    href: `/${locale}/${d.slug}`,
    title: d.title,
    mediaLabel: 'MEME',
    coverImage: d.coverImage,
    seed: typeof d.id === 'number' ? d.id : 0,
  }))
  return (
    <PageShell locale={locale} title={section.title[locale]} intro={section.intro[locale]}>
      <Link
        href={`/${locale}/daily`}
        className="my-5 flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-card border border-border-cool bg-surface-info p-4 text-link"
      >
        <span className="text-xl font-semibold text-heading">{dailyCopy[locale].title}</span>
        <span className="underline underline-offset-2">{dailyCopy[locale].link} →</span>
      </Link>
      <TopicFilter
        locale={locale}
        basePath={`/${locale}/${SLUG}`}
        available={topics}
        active={topic}
      />
      <ContentList locale={locale} items={items} />
      <Pagination
        locale={locale}
        basePath={`/${locale}/${SLUG}`}
        page={page}
        totalPages={totalPages}
        params={{ topic }}
      />
    </PageShell>
  )
}

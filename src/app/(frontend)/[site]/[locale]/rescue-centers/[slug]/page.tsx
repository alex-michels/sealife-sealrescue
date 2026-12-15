import Link from 'next/link'
import { notFound } from 'next/navigation'
import { buildAlternates } from '@/i18n/alternates'
import { sites } from '@/site/config'
import { socialMetadata } from '@/site/social'
import { readCenters } from '@/rescue/readCenters'
import { requireDetail, type SlugParams } from '@/app/(frontend)/_components/sections/section'
import { CenterCard } from '@/app/(frontend)/_components/rescue/CenterCard'

const SLUG = 'rescue-centers'

async function detail(params: SlugParams) {
  const context = await requireDetail(params, SLUG)
  const [center] = await readCenters(context.locale, context.slug)
  if (!center) notFound()
  return { ...context, center }
}

export async function generateMetadata({ params }: { params: SlugParams }) {
  const { site, locale, center, section } = await detail(params)
  const path = `/${SLUG}/${center.slug}`
  return {
    title: center.name,
    alternates: buildAlternates(path, locale, sites[site]),
    ...socialMetadata({
      site,
      locale,
      title: center.name,
      description: section.title[locale],
      path,
    }),
  }
}

export default async function CenterDetail({ params }: { params: SlugParams }) {
  const { locale, section, center } = await detail(params)
  return (
    <div className="mx-auto max-w-3xl px-5 py-10">
      <Link
        href={`/${locale}/${SLUG}`}
        className="mb-4 inline-block min-h-6 font-mono text-sm text-link underline"
      >
        ← {section.title[locale]}
      </Link>
      <CenterCard center={center} locale={locale} detail />
    </div>
  )
}

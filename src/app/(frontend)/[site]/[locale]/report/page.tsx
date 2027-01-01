import {
  requireSection,
  sectionMetadata,
  type RouteParams,
  type SearchParams,
} from '@/app/(frontend)/_components/sections/section'
import { SectionShell } from '@/app/(frontend)/_components/sections/SectionShell'
import { ReportForm } from '@/app/(frontend)/_components/rescue/ReportForm'
import { centerSlug } from '@/report/fields'
import { reportChallenge } from '@/report/turnstile'

const SLUG = 'report'

export function generateMetadata({ params }: { params: RouteParams }) {
  return sectionMetadata(params, SLUG)
}

export default async function ReportPage({
  params,
  searchParams,
}: {
  params: RouteParams
  searchParams: SearchParams
}) {
  const { locale, section } = await requireSection(params, SLUG)
  const { center, review } = await searchParams
  return (
    <SectionShell
      locale={locale}
      title={section.title[locale]}
      intro={section.intro[locale]}
      narrow
    >
      <ReportForm
        locale={locale}
        review={review === '1'}
        center={typeof center === 'string' && centerSlug.test(center) ? center : undefined}
        challenge={reportChallenge()}
      />
    </SectionShell>
  )
}

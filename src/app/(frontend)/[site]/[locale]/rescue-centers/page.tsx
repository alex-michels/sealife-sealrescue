import Link from 'next/link'
import { Suspense } from 'react'
import type { Locale } from '@/i18n/config'
import { t } from '@/i18n/ui'
import { readCenters } from '@/rescue/readCenters'
import {
  requireSection,
  sectionMetadata,
  type RouteParams,
  type SearchParams,
} from '@/app/(frontend)/_components/sections/section'
import { SectionShell } from '@/app/(frontend)/_components/sections/SectionShell'
import { CenterCard, countryName } from '@/app/(frontend)/_components/rescue/CenterCard'
import { MapToggle } from '@/app/(frontend)/_components/rescue/MapToggle'
import { CardGridSkeleton } from '@/app/(frontend)/_components/ui/CardGridSkeleton'
import { statusLabel } from '@/app/(frontend)/_components/ui/StatusDot'
import { buttonClasses } from '@/app/(frontend)/_components/ui/Button'

const SLUG = 'rescue-centers'
const statuses = ['all', 'active', 'needs_check', 'unconfirmed', 'link_broken'] as const

export function generateMetadata({ params }: { params: RouteParams }) {
  return sectionMetadata(params, SLUG)
}

export default async function RescueCentersPage({
  params,
  searchParams,
}: {
  params: RouteParams
  searchParams: SearchParams
}) {
  const { locale, section } = await requireSection(params, SLUG)
  return (
    <SectionShell locale={locale} title={section.title[locale]} intro={section.intro[locale]}>
      <Suspense
        fallback={
          <div role="status">
            <span className="sr-only">{t(locale, 'loading')}</span>
            <CardGridSkeleton count={3} />
          </div>
        }
      >
        <Directory locale={locale} searchParams={searchParams} />
      </Suspense>
    </SectionShell>
  )
}

async function Directory({ locale, searchParams }: { locale: Locale; searchParams: SearchParams }) {
  const [centers, query] = await Promise.all([readCenters(locale), searchParams])
  const base = `/${locale}/${SLUG}`
  if (!centers.length)
    return (
      <div className="rounded-card border border-border bg-surface p-6">
        <p>{t(locale, 'emptyRescue')}</p>
        <Link href={`/${locale}/report`} className={buttonClasses('ghost', 'md', 'mt-4')}>
          {t(locale, 'suggestCenter')}
        </Link>
      </div>
    )
  const countries = [...new Set(centers.map((c) => c.country))]
  const regions = [...new Set(centers.flatMap((c) => (c.region ? [c.region] : [])))]
  const country = countries.find((c) => c === query.country) ?? ''
  const region = regions.find((r) => r === query.region) ?? ''
  const phone = query.phone === '1'
  const emergency = query.emergency === '1'
  const active = statuses.find((s) => s === query.status) ?? 'all'
  const eligible = centers.filter(
    (c) =>
      (!country || country === c.country) &&
      (!region || region === c.region) &&
      (!phone || c.phone?.trim() || c.emergencyPhone?.trim()),
  )
  const withEmergency = eligible.filter((c) => c.emergencyPhone?.trim())
  const emergencyCount = withEmergency.filter((c) => active === 'all' || c.status === active).length
  const subset = emergency ? withEmergency : eligible
  const matches = (status: (typeof statuses)[number]) =>
    subset.filter((c) => status === 'all' || c.status === status)
  const filtered = matches(active)
  const markers = filtered.flatMap(
    ({ slug, name, location, status, country, region, verifiedFields, dispatchOnly }) =>
      location
        ? [
            {
              slug,
              name,
              place: [countryName(country, locale), region].filter(Boolean).join(' · '),
              point: location,
              status,
              verified: verifiedFields.includes('location'),
              dispatchOnly: Boolean(dispatchOnly),
            },
          ]
        : [],
  )
  const selector = 'block min-h-10 max-w-full rounded-btn border border-border bg-surface px-2'
  return (
    <>
      <form method="get" action={base} className="mb-5 flex flex-wrap items-end gap-3">
        {active !== 'all' && <input type="hidden" name="status" value={active} />}
        {query.site === 'sealrescue' && <input type="hidden" name="site" value="sealrescue" />}
        <label className="max-w-full">
          {t(locale, 'country')}
          <select className={selector} name="country" defaultValue={country} key={country}>
            <option value="">{t(locale, 'filterAll')}</option>
            {countries.map((c) => (
              <option key={c} value={c}>
                {countryName(c, locale)}
              </option>
            ))}
          </select>
        </label>
        {!!regions.length && (
          <label className="max-w-full">
            {t(locale, 'region')}
            <select className={selector} name="region" defaultValue={region} key={region}>
              <option value="">{t(locale, 'filterAll')}</option>
              {regions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex min-h-10 items-center gap-2">
          <input
            type="checkbox"
            name="phone"
            value="1"
            defaultChecked={phone}
            key={String(phone)}
          />
          {t(locale, 'withPhone')}
        </label>
        <label className="flex min-h-10 items-center gap-2">
          <input
            type="checkbox"
            name="emergency"
            value="1"
            defaultChecked={emergency}
            key={String(emergency)}
          />
          {t(locale, 'withEmergency')}
          <span className="font-mono text-xs">{emergencyCount}</span>
        </label>
        <button type="submit" className={buttonClasses('ghost', 'md')}>
          {t(locale, 'applyFilters')}
        </button>
        <Link
          href={query.site === 'sealrescue' ? base + '?site=sealrescue' : base}
          className="inline-flex min-h-10 items-center text-link underline"
        >
          {t(locale, 'resetFilters')}
        </Link>
      </form>
      <nav aria-label={t(locale, 'filters')} className="flex flex-wrap gap-2">
        {statuses.map((status) => {
          const params = new URLSearchParams()
          if (country) params.set('country', country)
          if (region) params.set('region', region)
          if (phone) params.set('phone', '1')
          if (emergency) params.set('emergency', '1')
          if (status !== 'all') params.set('status', status)
          if (query.site === 'sealrescue') params.set('site', 'sealrescue')
          return (
            <Link
              key={status}
              href={params.size ? base + '?' + params : base}
              aria-current={status === active ? 'true' : undefined}
              className="inline-flex min-h-8 items-center gap-2 rounded-btn border border-border px-3 py-1 text-sm aria-current:border-border-cool aria-current:bg-surface-info aria-current:font-semibold"
            >
              {status === 'all' ? t(locale, 'filterAll') : statusLabel(status, locale)}
              <span className="font-mono text-xs">{matches(status).length}</span>
            </Link>
          )
        })}
      </nav>
      <p className="my-4 text-sm text-muted">
        <span role="status">
          {t(locale, 'resultsCount')} · {filtered.length}
        </span>
        {markers.length > 0 && (
          <a href="#center-map-toggle" className="ms-4 inline-block min-h-6 text-link underline">
            {locale === 'ru' ? 'К карте' : 'Skip to map'} ↓
          </a>
        )}
      </p>
      {!filtered.length ? (
        <p>{t(locale, 'emptyFilter')}</p>
      ) : (
        <ul className="mb-5 space-y-4">
          {filtered.map((center) => (
            <li key={center.id}>
              <CenterCard center={center} locale={locale} />
            </li>
          ))}
        </ul>
      )}
      <MapToggle markers={markers} locale={locale} />
    </>
  )
}

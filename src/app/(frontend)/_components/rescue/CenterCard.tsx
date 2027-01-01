import Link from 'next/link'
import { RichText } from '@payloadcms/richtext-lexical/react'
import type { Locale } from '@/i18n/config'
import { t } from '@/i18n/ui'
import { directions, type PublicCenter } from '@/rescue/directory'
import { buttonClasses } from '../ui/Button'
import { AiBadge } from '../content/AiBadge'
import { VerificationStamp } from '../ui/VerificationStamp'

const operators = {
  government: 'operatorGovernment',
  ngo: 'operatorNgo',
  other: 'operatorOther',
} as const

export function CenterCard({
  center,
  locale,
  detail = false,
}: {
  center: PublicCenter
  locale: Locale
  detail?: boolean
}) {
  const route = center.dispatchOnly ? null : directions(center)
  const size = detail ? 'md' : 'sm'
  const languages = new Intl.DisplayNames(locale, { type: 'language' })
  const country = countryName(center.country, locale)
  const operator =
    center.operatorType && center.operatorType !== 'unknown'
      ? t(locale, operators[center.operatorType])
      : null
  const fieldStatus = (field: PublicCenter['verifiedFields'][number]) => (
    <span className="text-xs font-medium">
      {t(locale, center.verifiedFields.includes(field) ? 'fieldVerified' : 'fieldUnverified')}
    </span>
  )
  const phoneAction = (field: 'phone' | 'emergencyPhone') => {
    const number = center[field]
    if (!number?.trim()) return null
    const emergency = field === 'emergencyPhone'
    const href = emergency ? center.emergencyHref : center.phoneHref
    const label = emergency ? t(locale, 'emergencyPhone') : href ? t(locale, 'call') : null
    const statusId = `${field}-status-${center.slug}`
    return (
      <div className="flex max-w-full flex-col items-start gap-1">
        {href ? (
          <a
            href={href}
            className={buttonClasses(
              emergency ? 'critical' : 'primary',
              size,
              'max-w-full flex-wrap',
            )}
            aria-describedby={statusId}
          >
            {label} <bdi>{number}</bdi>
          </a>
        ) : (
          <span>
            {label} <bdi>{number}</bdi>
          </span>
        )}
        <span id={statusId} className="text-muted">
          {fieldStatus(field)}
        </span>
      </div>
    )
  }
  return (
    <article
      id={`center-${center.slug}`}
      tabIndex={-1}
      className="scroll-mt-24 rounded-card border border-border bg-surface p-5 [overflow-wrap:anywhere] target:border-primary"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {detail ? (
            <h1 className="text-3xl">{center.name}</h1>
          ) : (
            <h2 className="text-xl">
              <Link
                href={`/${locale}/rescue-centers/${center.slug}`}
                className="hover:text-link underline"
              >
                {center.name}
              </Link>
            </h2>
          )}
          <p className="mt-1 text-muted">{[country, center.region].filter(Boolean).join(' · ')}</p>
          {center.address && (
            <p className="mt-1 whitespace-pre-line">
              {center.address} · {fieldStatus('address')}
            </p>
          )}
        </div>
        <VerificationStamp
          locale={locale}
          status={center.status}
          agentCheckedAt={center.verifiedByAgentAt}
          humanReviewedAt={center.verifiedByHumanAt}
        />
      </div>
      {center.dispatchOnly && (
        <p className="mt-3 rounded-btn bg-surface-info p-3 font-semibold">
          {t(locale, 'dispatchOnly')} {fieldStatus('dispatchOnly')}
        </p>
      )}
      {center.status !== 'active' && (
        <p className="mt-3 text-sm font-medium">{t(locale, 'verifyFirst')}</p>
      )}
      <div className="mt-4 flex flex-wrap items-start gap-2">
        {phoneAction('emergencyPhone')}
        {phoneAction('phone')}
        {center.websiteStatus === 'broken' && (
          <span className="text-sm text-muted">{t(locale, 'websiteBroken')}</span>
        )}
        {center.website && (
          <a href={center.website} rel="noreferrer" className={buttonClasses('ghost', size)}>
            {t(locale, 'website')} {fieldStatus('website')}
          </a>
        )}
        {center.socialLinks.map(({ platform, url }, i) => (
          <a key={i} href={url} rel="noreferrer" className={buttonClasses('ghost', size)}>
            {platform === 'other' ? t(locale, 'socialLink') : platform.toUpperCase()}{' '}
            {fieldStatus('socialLinks')}
          </a>
        ))}
        {route && (
          <a href={route} rel="noreferrer" className={buttonClasses('ghost', size)}>
            {t(locale, 'route')} {fieldStatus(center.location ? 'location' : 'address')}
          </a>
        )}
        <Link
          href={`/${locale}/report?center=${center.slug}`}
          className={buttonClasses('ghost', size)}
        >
          {t(locale, 'reportIssue')}
        </Link>
      </div>
      {(center.serviceArea || center.operatingHours || operator) && (
        <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          {center.serviceArea && (
            <div>
              <dt className="font-semibold">{t(locale, 'serviceArea')}</dt>
              <dd className="whitespace-pre-line">
                {center.serviceArea} · {fieldStatus('serviceArea')}
              </dd>
            </div>
          )}
          {center.operatingHours && (
            <div>
              <dt className="font-semibold">{t(locale, 'operatingHours')}</dt>
              <dd className="whitespace-pre-line">
                {center.operatingHours} · {fieldStatus('operatingHours')}
              </dd>
            </div>
          )}
          {operator && (
            <div>
              <dt className="font-semibold">{t(locale, 'operatorType')}</dt>
              <dd>
                {operator} · {fieldStatus('operatorType')}
              </dd>
            </div>
          )}
        </dl>
      )}
      {!!center.operatingLanguages?.length && (
        <p className="mt-4 text-sm">
          {t(locale, 'languages')} ·{' '}
          {center.operatingLanguages
            .map((code) => (code === 'other' ? t(locale, 'otherLanguage') : languages.of(code)))
            .join(', ')}
        </p>
      )}
      {detail && center.description?.root?.children?.length ? (
        <div className="mt-5">
          <h2 className="text-lg font-semibold">{locale==='ru'?'Описание центра':'About the center'}</h2>
          <RichText data={center.description} />
          <AiBadge locale={locale} provenance={center.provenance} />
        </div>
      ) : null}
      {detail && center.verificationScore != null && (
        <p className="mt-4 text-sm text-muted">
          {t(locale, 'score')} ·{' '}
          {new Intl.NumberFormat(locale, { style: 'percent' }).format(center.verificationScore)}
        </p>
      )}
      {center.sourceOrigins.length > 0 && (
        <p className="mt-3 flex flex-wrap gap-2 text-sm text-muted">
          {t(locale, 'sources')}
          {center.sourceOrigins.map((url) => (
            <a
              key={url}
              href={url}
              className="inline-block min-h-6 text-link underline"
              rel="noreferrer"
            >
              {new URL(url).hostname}
            </a>
          ))}
        </p>
      )}
    </article>
  )
}

export function countryName(country: string, locale: Locale) {
  return /^[A-Z]{2}$/.test(country)
    ? (new Intl.DisplayNames(locale, { type: 'region' }).of(country) ?? country)
    : country
}

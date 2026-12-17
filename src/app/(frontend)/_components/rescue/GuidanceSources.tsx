import type { Locale } from '@/i18n/config'
import { t } from '@/i18n/ui'
import { AiBadge } from '../content/AiBadge'

const references = [
  ['Seal Rescue Ireland', 'https://www.sealrescueireland.org/what-we-do/rescue/'],
  ['British Divers Marine Life Rescue', 'https://bdmlr.org.uk/what-to-do-if'],
  [
    'NOAA Fisheries',
    'https://www.fisheries.noaa.gov/national/marine-life-distress/how-tell-when-seal-sea-lion-or-fur-seal-needs-help',
  ],
] as const

// Credit only the built-in edition. Editors can change text in either locale
// independently. Saving CMS overrides does not imply a professional review.
export function GuidanceSources({ locale }: { locale: Locale }) {
  return (
    <aside
      className="mt-8 border-t border-border pt-4 text-sm text-muted"
      aria-label={t(locale, 'sources')}
    >
      <p className="font-medium">{t(locale, 'guidanceEdition')}</p>
      <AiBadge
        locale={locale}
        provenance={{ aiAssisted: true, aiTranslated: locale === 'ru', aiChecked: true }}
      />
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
        {references.map(([name, href]) => (
          <li key={href}>
            <a
              href={href}
              hrefLang="en"
              rel="noreferrer"
              className="inline-flex min-h-6 items-center text-link underline"
            >
              {name}
            </a>
          </li>
        ))}
      </ul>
    </aside>
  )
}

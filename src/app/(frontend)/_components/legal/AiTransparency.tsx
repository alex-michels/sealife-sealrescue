import type { RouteLocale } from '@/i18n/config'
import { aiTransparency, englishTransparencyLink } from '@/site/aiTransparency'
import Link from 'next/link'

/** DE keeps the original German legal document and an English chrome link. */
export function AiTransparency({ lang }: { lang: RouteLocale }) {
  if (lang === 'de')
    return (
      <p lang="en">
        <Link
          href={englishTransparencyLink.href}
          className="inline-flex min-h-6 items-center text-link underline"
        >
          {englishTransparencyLink.label}
        </Link>
      </p>
    )
  const labels = aiTransparency(lang)
  return (
    <section aria-labelledby="ai-title" id="ai-transparency" className="scroll-mt-24">
      <h2 id="ai-title">{labels.title}</h2>
      <p>{labels.lead}</p>
      <dl className="space-y-4">
        {labels.items.map(({ key, label, explanation }) => (
          <div key={key}>
            <dt className="font-semibold">{label}</dt>
            <dd>{explanation}</dd>
          </div>
        ))}
      </dl>
      <p>{labels.close}</p>
    </section>
  )
}

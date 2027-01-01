import { t } from '@/i18n/ui'
import type { Locale, RouteLocale } from '@/i18n/config'
import type { ProvenanceMarkKey } from '@/content/provenance'
import Link from 'next/link'

const copy = {
  en: {
    title: 'How we use AI',
    lead: 'We use AI to help draft and translate materials and compare claims with references. Editors decide what to publish. Automated checks can miss errors.',
    items: {
      aiAssisted: 'AI helped prepare the draft.',
      aiTranslated:
        'AI translated this language version. Look for a separate review label to see if someone checked it.',
      aiChecked:
        'An automated process compared claims with sources. It may have missed a change or misunderstood a source.',
      sourceVerified:
        'The team recorded a source check for this material. A center’s phone, opening hours and other details have independent verification marks.',
      humanReviewed:
        'A person reviewed this language version. We show the review date when available.',
      legacy: 'An older record notes AI involvement without saying which steps used it.',
    },
    close:
      'A missing label leaves that step unknown. For rescue information, check the date and source beside each contact. Use the operator contact above to flag mistakes.',
  },
  ru: {
    title: 'Как мы используем ИИ',
    lead: 'ИИ помогает готовить черновики, переводить материалы и сопоставлять утверждения с источниками. Решение о публикации принимает редактор. Автоматическая проверка может пропустить ошибку.',
    items: {
      aiAssisted: 'При подготовке черновика использовали ИИ.',
      aiTranslated:
        'Эту версию текста перевёл ИИ. Если её проверил человек, об этом говорит отдельная метка.',
      aiChecked:
        'Программа сравнила утверждения с источниками. Она могла пропустить обновление или неверно понять источник.',
      sourceVerified:
        'Редакция зафиксировала проверку источников материала. У телефона центра, часов работы и других сведений свои отметки проверки.',
      humanReviewed:
        'Человек проверил текст на этом языке. Если известна дата проверки, она стоит рядом с меткой.',
      legacy: 'В старой записи отмечено участие ИИ без уточнения этапа работы.',
    },
    close:
      'Если метки нет, у нас нет сведений об этом этапе. В справочнике спасения смотрите на даты и источники у конкретных контактов. Сообщить об ошибке можно по контакту оператора выше.',
  },
} satisfies Record<
  Locale,
  { title: string; lead: string; items: Record<ProvenanceMarkKey, string>; close: string }
>

const keys = {
  aiAssisted: 'provAiAssisted',
  aiTranslated: 'provAiTranslated',
  aiChecked: 'provAiChecked',
  sourceVerified: 'provSourceVerified',
  humanReviewed: 'provHumanReviewed',
  legacy: 'aiGenerated',
} as const satisfies Record<ProvenanceMarkKey, Parameters<typeof t>[1]>

/** DE keeps the original German legal document and an English chrome link. */
export function AiTransparency({ lang }: { lang: RouteLocale }) {
  if (lang === 'de')
    return (
      <p lang="en">
        <Link
          href="/en/legal-notice#ai-transparency"
          className="inline-flex min-h-6 items-center text-link underline"
        >
          How we use AI (English)
        </Link>
      </p>
    )
  const labels = copy[lang]
  return (
    <section aria-labelledby="ai-title" id="ai-transparency" className="scroll-mt-24">
      <h2 id="ai-title">{labels.title}</h2>
      <p>{labels.lead}</p>
      <dl className="space-y-4">
        {(Object.keys(keys) as ProvenanceMarkKey[]).map((key) => (
          <div key={key}>
            <dt className="font-semibold">{t(lang, keys[key])}</dt>
            <dd>{labels.items[key]}</dd>
          </div>
        ))}
      </dl>
      <p>{labels.close}</p>
    </section>
  )
}

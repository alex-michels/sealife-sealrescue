import type { compareTranslations } from '@/content/translationDiff'
import type { Locale } from '@/i18n/config'

type Props = {
  language: Locale
  comparison: ReturnType<typeof compareTranslations>
  enMarks: string[]
  ruMarks: string[]
}

const copy = {
  en: {
    comparison: 'Translation comparison',
    status: 'Translation status',
    current: 'Up to date',
    stale: 'Out of date',
    review: 'Needs review',
    missing: 'Translation missing',
    noSource: 'Source missing',
    unknown: 'Unknown',
    translatedAt: 'Translated',
    matched:
      'Changes are shown against the English version used for this translation. Formatting changes may look identical in plain text.',
    unavailable: 'The original English version is unavailable. Field changes cannot be shown.',
    none: 'No earlier English version was compared.',
    field: 'Field',
    source: 'EN · Source',
    translation: 'RU · Translation',
    changed: 'English field changed',
    previous: 'Previous English text',
    provenance: 'Provenance',
    noData: 'No data',
    empty: 'Empty',
    noFields: 'No fields to compare.',
    fact: 'Fact',
    question: 'Question',
    option: 'Option',
    explanation: 'Explanation',
  },
  ru: {
    comparison: 'Сравнение перевода',
    status: 'Статус перевода',
    current: 'Актуален',
    stale: 'Устарел',
    review: 'Требует проверки',
    missing: 'Нет перевода',
    noSource: 'Нет оригинала',
    unknown: 'Неизвестен',
    translatedAt: 'Дата перевода',
    matched:
      'Поля сопоставлены с английской версией, с которой делали перевод. Изменения форматирования могут быть незаметны в обычном тексте.',
    unavailable: 'Исходная английская версия недоступна. Показать изменения по полям нельзя.',
    none: 'Сравнение с прежней английской версией не проводилось.',
    field: 'Поле',
    source: 'EN · Оригинал',
    translation: 'RU · Перевод',
    changed: 'Поле оригинала изменено',
    previous: 'Прежний английский текст',
    provenance: 'Происхождение и проверка',
    noData: 'Нет данных',
    empty: 'Пусто',
    noFields: 'Нет полей для сравнения.',
    fact: 'Факт',
    question: 'Вопрос',
    option: 'Вариант',
    explanation: 'Пояснение',
  },
}

const fields: Record<string, Record<Locale, string>> = {
  title: { en: 'Title', ru: 'Заголовок' },
  excerpt: { en: 'Excerpt', ru: 'Анонс' },
  body: { en: 'Body', ru: 'Основной текст' },
  'seo.metaTitle': { en: 'SEO title', ru: 'SEO-заголовок' },
  'seo.metaDescription': { en: 'Meta description', ru: 'Метаописание' },
  description: { en: 'Description', ru: 'Описание' },
  operatingHours: { en: 'Operating hours', ru: 'Часы работы' },
  serviceArea: { en: 'Service area', ru: 'Зона обслуживания' },
  name: { en: 'Name', ru: 'Название' },
  size: { en: 'Size', ru: 'Размер' },
  region: { en: 'Range', ru: 'Ареал' },
  how: { en: 'How to play', ru: 'Как играть' },
}

function fieldLabel(field: string, language: Locale) {
  if (Object.hasOwn(fields, field)) return fields[field][language]
  const t = copy[language]
  const fact = /^facts\[(\d+)\]\.text$/.exec(field)
  if (fact) return `${t.fact} ${fact[1]}`
  const question = /^questions\[(\d+)\]\.(question|explanation|options\[(\d+)\]\.text)$/.exec(field)
  if (!question) return field
  const label = `${t.question} ${question[1]}`
  if (question[3]) return `${label} · ${t.option} ${question[3]}`
  return question[2] === 'explanation' ? `${label} · ${t.explanation}` : label
}

function Marks({ marks, empty }: { marks: string[]; empty: string }) {
  if (!marks.length) return <em>{empty}</em>
  return (
    <ul style={{ margin: 0, paddingInlineStart: '1.2rem' }}>
      {marks.map((mark) => (
        <li key={mark}>{mark}</li>
      ))}
    </ul>
  )
}

function TextValue({ text, lang, empty }: { text: string; lang: Locale; empty: string }) {
  return text.trim() ? (
    <div lang={lang} dir="auto" style={{ whiteSpace: 'pre-wrap' }}>
      {text}
    </div>
  ) : (
    <div>
      <em>{empty}</em>
    </div>
  )
}

export function TranslationComparison({ language, comparison, enMarks, ruMarks }: Props) {
  const t = copy[language]
  const { status, baseline, translatedAt, rows } = comparison
  const date = translatedAt ? new Date(translatedAt) : null
  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
        <span>
          {t.status} · <strong>{t[status]}</strong>
        </span>
        {date && Number.isFinite(date.getTime()) && (
          <span>
            {t.translatedAt} ·{' '}
            <time dateTime={date.toISOString()}>
              {date.toLocaleString(language, { timeZone: 'UTC' })} UTC
            </time>
          </span>
        )}
      </div>
      {(baseline !== 'none' || status === 'unknown' || status === 'review') && <p>{t[baseline]}</p>}
      <div
        className="table table--appearance-condensed"
        role="region"
        aria-label={t.comparison}
        tabIndex={0}
      >
        <table
          aria-label={t.comparison}
          style={{
            tableLayout: 'fixed',
            width: '100%',
            minWidth: '36rem',
            overflowWrap: 'anywhere',
            textAlign: 'start',
          }}
        >
          <thead style={{ color: 'var(--theme-text)' }}>
            <tr>
              <th scope="col" style={{ width: '20%' }}>
                {t.field}
              </th>
              <th scope="col">{t.source}</th>
              <th scope="col">{t.translation}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{t.provenance}</th>
              <td>
                <Marks marks={enMarks} empty={t.noData} />
              </td>
              <td>
                <Marks marks={ruMarks} empty={t.noData} />
              </td>
            </tr>
            {!rows.length && (
              <tr>
                <td colSpan={3}>{t.noFields}</td>
              </tr>
            )}
            {rows.map(({ field, en, ru, previous, changed }) => (
              <tr key={field}>
                <th scope="row">{fieldLabel(field, language)}</th>
                <td
                  style={changed ? { borderInlineStart: '3px solid var(--theme-text)' } : undefined}
                >
                  {changed && <strong>{t.changed}</strong>}
                  <TextValue lang="en" text={en} empty={t.empty} />
                  {changed && previous !== undefined && (
                    <div
                      style={{
                        marginBlockStart: '0.5rem',
                        paddingBlockStart: '0.5rem',
                        borderTop: '1px solid var(--theme-border-color)',
                      }}
                    >
                      <strong>{t.previous}</strong>
                      <TextValue lang="en" text={previous} empty={t.empty} />
                    </div>
                  )}
                </td>
                <td>
                  <TextValue lang="ru" text={ru} empty={t.empty} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

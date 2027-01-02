import { z } from 'zod'
import { article, type EditorialArticle } from '@/agents/editorialFields'
import manifest from '@/agents/editorialManifest.json'
import type { AgentProposal } from '@/payload-types'

const preview = z.object({
  diff: z.strictObject({
    editorialEntry: z.strictObject({ from: z.null(), to: article }),
  }),
  evidence: z.object({
    format: z.literal('editorial-v1'),
    sources: z.array(z.object({ url: z.string(), checkedAt: z.string(), sourceId: z.number() })),
  }),
  sources: z.array(z.number().int().positive()),
})

// The queue requests depth 0. This only checks what can be displayed together.
// The server recomputes the digest and locks the live sources on both approve and apply.
export function previewArticle(doc: AgentProposal) {
  const result = preview.safeParse(doc)
  if (!result.success) return null
  const { diff, evidence, sources } = result.data
  const entry = diff.editorialEntry.to
  const digest = (manifest as Record<string, string>)[entry.slug]
  if (
    typeof digest !== 'string' ||
    doc.summary !== `[editorial-v1/${digest}] ${entry.title.en}` ||
    entry.sources.length !== sources.length ||
    evidence.sources.length !== sources.length ||
    entry.sources.some(({ url, checkedAt }, i) => {
      const ref = evidence.sources[i]
      return ref.sourceId !== sources[i] || ref.url !== url || ref.checkedAt !== checkedAt
    })
  )
    return null
  return entry
}

const labels = {
  en: {
    caption: 'Compare the English draft with its Russian translation',
    title: 'Title',
    summary: 'Summary',
    paragraph: 'Paragraph',
    evidence: 'Sources',
    checked: 'Checked',
    confidence: 'AI confidence',
  },
  ru: {
    caption: 'Сверка английского черновика и русского перевода',
    title: 'Заголовок',
    summary: 'Анонс',
    paragraph: 'Абзац',
    evidence: 'Источники',
    checked: 'Дата сверки',
    confidence: 'Уверенность ИИ',
  },
}

export function ArticleComparison({
  entry,
  language,
}: {
  entry: EditorialArticle
  language: keyof typeof labels
}) {
  const t = labels[language]
  const rows = [
    { label: t.title, ...entry.title, sourceIds: [] },
    { label: t.summary, ...entry.summary, sourceIds: [] },
    ...entry.paragraphs.map((p, index) => ({ label: `${t.paragraph} ${index + 1}`, ...p })),
  ]
  return (
    <div
      style={{ overflowX: 'auto', overflowWrap: 'anywhere' }}
      tabIndex={0}
      role="region"
      aria-label={t.caption}
    >
      <table>
        <caption>{t.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{entry.slug}</th>
            <th scope="col" lang="en">
              English
            </th>
            <th scope="col" lang="ru">
              Русский
            </th>
            <th scope="col">{t.evidence}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ label, en, ru, sourceIds }) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td lang="en" style={{ minWidth: '16rem' }}>
                {en}
              </td>
              <td lang="ru" style={{ minWidth: '16rem' }}>
                {ru}
              </td>
              <td style={{ minWidth: '14rem' }}>
                {entry.sources
                  .filter(({ id }) => sourceIds.includes(id))
                  .map((source) => (
                    <p key={source.id}>
                      <a href={source.url} target="_blank" rel="noopener noreferrer">
                        <span lang="en">{source.title}</span> ({new URL(source.url).hostname})
                      </a>
                      <br />
                      {t.checked} <time dateTime={source.checkedAt}>{source.checkedAt}</time>
                      <br />
                      {t.confidence} {Math.round(100 * source.confidence)}%
                    </p>
                  ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

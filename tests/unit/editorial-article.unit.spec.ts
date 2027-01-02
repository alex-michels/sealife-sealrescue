import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readdirSync, readFileSync } from 'node:fs'
import {
  ArticleComparison,
  previewArticle,
} from '@/app/(payload)/admin/components/ArticleComparison'
import { article } from '@/agents/editorialFields'
import { packProposal } from '@/agents/editorialPack'
import type { AgentProposal } from '@/payload-types'
import sample from '../../docs/editorial/drafts/saimaa-seal-photo-id.json'

function proposal(raw: unknown): AgentProposal {
  const entry = article.parse(raw)
  return {
    ...packProposal(
      entry,
      entry.sources.map((_, i) => i + 1),
    ),
    id: 1,
    status: 'pending',
    createdAt: '2027-01-02T00:00:00Z',
    updatedAt: '2027-01-02T00:00:00Z',
  }
}

describe('M1-T07 · bilingual article review', () => {
  it('can compare every article and cite each paragraph in both interfaces', () => {
    const dir = 'docs/editorial/drafts/'
    const files = readdirSync(dir).filter((f) => f.endsWith('.json'))
    expect(files.length).toBeGreaterThanOrEqual(20)
    for (const file of files) {
      const entry = previewArticle(proposal(JSON.parse(readFileSync(dir + file, 'utf8'))))
      if (!entry) throw Error(file)
      for (const language of ['en', 'ru'] as const) {
        const html = renderToStaticMarkup(createElement(ArticleComparison, { entry, language }))
        expect(html).toContain(language === 'en' ? 'English draft' : 'русского перевода')
        expect(html.match(/<td lang="ru"/g)).toHaveLength(entry.paragraphs.length + 2)
        expect(html.match(/<td lang="en"/g)).toHaveLength(entry.paragraphs.length + 2)
        expect(html.match(/<time /g)).toHaveLength(
          entry.paragraphs.flatMap((p) => p.sourceIds).length,
        )
      }
    }
  })

  it('does not present a stale release, unrelated evidence or ambiguous citations as ready', () => {
    const doc = proposal(sample)
    expect(previewArticle({ ...doc, summary: 'previous release' })).toBeNull()
    expect(previewArticle({ ...doc, sources: [2, 1] })).toBeNull()
    expect(previewArticle({ ...doc, evidence: { format: 'editorial-v1', sources: [] } })).toBeNull()
    expect(previewArticle({ ...doc, diff: null })).toBeNull()
    const changed = structuredClone(sample)
    changed.sources[0].url = 'https://other.example/'
    expect(
      previewArticle({ ...doc, diff: { editorialEntry: { from: null, to: changed } } }),
    ).toBeNull()
    changed.sources[0].url = 'javascript:alert(1)'
    expect(article.safeParse(changed).success).toBe(false)
    const repeated = structuredClone(sample)
    repeated.paragraphs[0].sourceIds.push(repeated.paragraphs[0].sourceIds[0])
    expect(article.safeParse(repeated).success).toBe(false)
  })
})

import { randomUUID } from 'node:crypto'
import { createLocalReq, getPayload } from 'payload'
import { expect, it } from 'vitest'
import config from '@/payload.config'
import { reviewProposal } from '@/agents/reviewService'
import { packProposal, entrySchema, citations } from '@/agents/editorialPack'
import type { AgentProposal } from '@/payload-types'
import species from '../../docs/editorial/quizzes/guess-the-seal.json'
import myths from '../../docs/editorial/quizzes/seal-myths.json'
import centers from '../../docs/rescue-centers/candidates.json'
import article from '../../docs/editorial/drafts/antarctic-fur-seal-family-calls.json'

it('an editor can apply only the exact bilingual editorial entry, once and privately', async () => {
  const payload = await getPayload({ config })
  const editor = await payload.create({
    collection: 'users',
    data: { email: randomUUID() + '@test.local', password: randomUUID(), role: 'editor' },
  })
  const proposals: number[] = [],
    sources: number[] = [],
    content: number[] = [],
    quizzes: number[] = [],
    createdCenters: number[] = []
  async function act(doc: AgentProposal, action: string) {
    return reviewProposal(await createLocalReq({ user: editor, locale: 'ru' }, payload), doc.id, {
      action,
      expectedUpdatedAt: doc.updatedAt,
    })
  }
  try {
    for (const raw of [article, centers[0], myths, species]) {
      const entry = entrySchema.parse(raw)
      const ids: number[] = []
      for (const { url } of citations(entry)) {
        const source = await payload.create({
          collection: 'sources',
          data: { url, type: 'manual', trustLevel: 0 },
        })
        sources.push(source.id)
        ids.push(source.id)
      }
      const data = packProposal(entry, ids)
      const doc = await payload.create({
        collection: 'agent-proposals',
        data: {
          ...data,
          status: 'pending',
          evidence: {
            ...data.evidence,
            reviewHistory: [{ action: 'approve' }],
            appliedTargetId: 999,
          },
        },
        depth: 0,
      })
      proposals.push(doc.id)
      expect(doc.evidence).not.toHaveProperty('reviewHistory')
      expect(doc.evidence).not.toHaveProperty('appliedTargetId')
      await expect(act(doc, 'apply')).rejects.toThrow('approved_proposal_required')
      await act(doc, 'approve')
      const approved = await payload.findByID({
        collection: 'agent-proposals',
        id: doc.id,
        depth: 0,
      })
      const result = await act(approved, 'apply')
      const id = Number(result.targetId)
      if ('paragraphs' in entry) content.push(id)
      else if ('questions' in entry) quizzes.push(id)
      else createdCenters.push(id)
      expect(await act(approved, 'apply')).toEqual(result)
      const anonymous = await payload.find({
        collection: data.targetCollection,
        overrideAccess: false,
        draft: false,
        where: { id: { equals: id } },
      })
      expect(anonymous.docs).toHaveLength(0)
      for (const locale of ['en', 'ru'] as const) {
        if ('paragraphs' in entry) {
          const draft = await payload.findByID({
            collection: 'content',
            id,
            depth: 0,
            draft: true,
            locale,
            fallbackLocale: false,
          })
          expect(draft).toMatchObject({
            _status: 'draft',
            translationStatus: 'current',
            title: entry.title[locale],
            excerpt: entry.summary[locale],
            sources: ids,
            provenance: {
              aiAssisted: true,
              aiTranslated: locale === 'ru',
              humanReviewed: false,
              sourceVerified: false,
            },
          })
          expect(JSON.stringify(draft.body)).toContain(entry.paragraphs[0]![locale].slice(0, 20))
        } else if ('questions' in entry) {
          const draft = await payload.findByID({
            collection: 'quizzes',
            id,
            draft: true,
            locale,
            fallbackLocale: false,
          })
          expect(draft).toMatchObject({
            _status: 'draft',
            title: entry.title[locale],
            description: entry.description[locale],
            provenance: {
              aiAssisted: true,
              aiTranslated: locale === 'ru',
              aiChecked: true,
              humanReviewed: false,
              sourceVerified: false,
            },
            questions: entry.questions.map((q) => ({
              card: 'cue' in q ? q.cue : 'myth',
              question: q.question[locale],
              explanation: q.explanation[locale],
              sourceUrl: q.source.url,
              options: q.options.map((o) => ({ text: o.text[locale], isCorrect: o.isCorrect })),
            })),
          })
        } else {
          const draft = await payload.findByID({
            collection: 'rescue-centers',
            id,
            depth: 0,
            draft: true,
            locale,
            fallbackLocale: false,
          })
          expect(draft).toMatchObject({
            _status: 'draft',
            status: 'needs_check',
            sources: ids,
            name: entry.name,
            phone: entry.phone,
            provenance: {
              aiAssisted: true,
              aiChecked: true,
              aiTranslated: locale === 'ru',
              humanReviewed: false,
            },
          })
          expect(draft.verifiedByHumanAt).toBeFalsy()
          expect(draft.provenance?.reviewedAt).toBeFalsy()
          expect(draft.provenance?.reviewedBy).toBeFalsy()
          expect(draft.fieldChecks ?? []).toHaveLength(0)
          expect(JSON.stringify(draft.description)).toContain(
            entry.description[locale].slice(0, 20),
          )
        }
      }
    }
  } finally {
    for (const id of proposals) await payload.delete({ collection: 'agent-proposals', id })
    for (const id of content) await payload.delete({ collection: 'content', id })
    for (const id of quizzes) await payload.delete({ collection: 'quizzes', id })
    for (const id of createdCenters) await payload.delete({ collection: 'rescue-centers', id })
    for (const id of sources) await payload.delete({ collection: 'sources', id })
    await payload.delete({ collection: 'users', id: editor.id })
    await payload.db.destroy?.()
  }
}, 120000)

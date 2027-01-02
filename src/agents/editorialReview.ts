import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import type { PayloadRequest } from 'payload'
import type { AgentProposal } from '../payload-types'
import { rich } from '../content/rich'
import { citations, readPack } from './editorialPack'
import { ReviewError } from './proposalReview'

/** Called only inside the editor's locked review transaction. Recheck source identity on both actions. */
export async function validatePack(req: PayloadRequest, doc: AgentProposal) {
  let parsed
  try {
    parsed = readPack(doc)
  } catch {
    throw new ReviewError('invalid_editorial_entry', 422)
  }
  const { entry, ids } = parsed
  const refs = citations(entry)
  const transactionID = await req.transactionID
  if (!transactionID) throw new ReviewError('transactions_required', 503)
  const db = req.payload.db.sessions?.[transactionID]?.db as
    Pick<PostgresAdapter['drizzle'], 'execute'> | undefined
  if (!db) throw new ReviewError('transactions_required', 503)
  await db.execute(
    sql`SELECT id FROM sources WHERE id IN (${sql.join(
      ids.map((id) => sql`${id}`),
      sql`, `,
    )}) ORDER BY id FOR SHARE`,
  )
  const { docs } = await req.payload.find({
    collection: 'sources',
    where: { id: { in: ids } },
    pagination: false,
    depth: 0,
    req,
    overrideAccess: false,
    select: { url: true },
  })
  if (
    !refs.every((ref, index) =>
      docs.some((source) => source.id === ids[index] && source.url === ref.url),
    )
  )
    throw new ReviewError('source_changed', 409)
  return parsed
}

export async function createPackDraft(req: PayloadRequest, doc: AgentProposal) {
  const { entry, ids: sources } = await validatePack(req, doc)
  const common = {
    req: { transactionID: req.transactionID, user: req.user, context: req.context },
    overrideAccess: false as const,
    depth: 0,
    draft: true as const,
  }
  // Never update a pre-existing slug. Both locale writes and the proposal transition are atomic.
  if ('questions' in entry) {
    const localized = (locale: 'en' | 'ru') => ({
      title: entry.title[locale],
      description: entry.description[locale],
      provenance: {
        aiAssisted: true,
        aiTranslated: locale === 'ru',
        aiChecked: true,
        humanReviewed: false,
        sourceVerified: false,
      },
      _status: 'draft' as const,
    })
    const questions = entry.questions.map((q) => ({
      card: 'cue' in q ? q.cue : ('myth' as const),
      question: q.question.en,
      explanation: q.explanation.en,
      sourceUrl: q.source.url,
      options: q.options.map((o) => ({ text: o.text.en, isCorrect: o.isCorrect })),
    }))
    const draft = await req.payload.create({
      ...common,
      collection: 'quizzes',
      locale: 'en',
      data: { slug: entry.slug, questions, ...localized('en') },
    })
    // The arrays are shared across locales. Keep both levels of row IDs on translation.
    const translated = entry.questions.map((q, i) => {
      const row = draft.questions?.[i]
      if (!row?.id) throw new ReviewError('missing_question_id', 409)
      return {
        ...questions[i],
        id: row.id,
        question: q.question.ru,
        explanation: q.explanation.ru,
        options: q.options.map((o, j) => {
          const id = row.options?.[j]?.id
          if (!id) throw new ReviewError('missing_option_id', 409)
          return { id, text: o.text.ru, isCorrect: o.isCorrect }
        }),
      }
    })
    await req.payload.update({
      ...common,
      collection: 'quizzes',
      id: draft.id,
      locale: 'ru',
      data: { ...localized('ru'), questions: translated },
    })
    return draft.id
  }
  if ('paragraphs' in entry) {
    const localized = (locale: 'en' | 'ru') => ({
      title: entry.title[locale],
      excerpt: entry.summary[locale],
      body: rich(entry.paragraphs.map((p) => p[locale])),
      provenance: {
        aiAssisted: true,
        aiTranslated: locale === 'ru',
        aiChecked: true,
        humanReviewed: false,
        sourceVerified: false,
      },
      _status: 'draft' as const,
    })
    const draft = await req.payload.create({
      ...common,
      collection: 'content',
      locale: 'en',
      data: {
        slug: entry.slug,
        type: 'article',
        topics: entry.topics,
        aiGenerated: true,
        sources,
        ...localized('en'),
      },
    })
    await req.payload.update({
      ...common,
      collection: 'content',
      id: draft.id,
      locale: 'ru',
      data: localized('ru'),
    })
    return draft.id
  }
  // These flags describe the bilingual text only. The contact fields remain unverified.
  const description = (locale: 'en' | 'ru') => ({
    description: rich([entry.description[locale]]),
    provenance: {
      aiAssisted: true,
      aiTranslated: locale === 'ru',
      aiChecked: true,
      humanReviewed: false,
    },
    _status: 'draft' as const,
  })
  const draft = await req.payload.create({
    ...common,
    collection: 'rescue-centers',
    locale: 'en',
    data: {
      name: entry.name,
      slug: entry.slug,
      country: entry.country,
      region: entry.region,
      phone: entry.phone,
      address: entry.address,
      website: entry.website,
      status: 'needs_check',
      sources,
      ...description('en'),
    },
  })
  await req.payload.update({
    ...common,
    collection: 'rescue-centers',
    id: draft.id,
    locale: 'ru',
    data: description('ru'),
  })
  return draft.id
}

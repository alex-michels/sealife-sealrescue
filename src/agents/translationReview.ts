import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import type { PayloadRequest } from 'payload'
import type { AgentProposal } from '../payload-types'
import { hasText, sourceHashOf } from '../content/localeStatus'
import { APPLY_PROPOSAL, REVIEW_PROPOSAL } from '../hooks/proposalLifecycle'
import { TRANSLATION_QUEUE } from '../hooks/translationAgent'
import { ReviewError, type ReviewRequest } from './proposalReview'
import { allowedSources } from './sourcePolicy'
import { buildMemory, checkSegment, hintsFor } from './translationMemory'
import { segmentsOf, applySegments } from './translationSegments'
import { submission, type Submission } from './translationContract'

const digest = (data: unknown) => createHash('sha256').update(JSON.stringify(data)).digest('hex')
const changed = (): never => {
  throw new ReviewError('target_changed')
}
const invalid = (): never => {
  throw new ReviewError('invalid_translation', 422)
}
const local = (req: PayloadRequest) => ({
  req: { transactionID: req.transactionID, user: req.user, context: req.context },
  depth: 0,
  fallbackLocale: false as const,
  overrideAccess: false as const,
})

async function transaction(req: PayloadRequest) {
  const id = await req.transactionID
  const db =
    id &&
    (req.payload.db.sessions?.[id]?.db as Pick<PostgresAdapter['drizzle'], 'execute'> | undefined)
  if (!db) throw new ReviewError('transactions_required', 503)
  return db
}

// Each locale gets its own request object, while writes and locked reads use the same transaction.
async function contextFor(req: PayloadRequest, id: number) {
  const db = req.transactionID ? await transaction(req) : null
  if (db) await db.execute(sql`SELECT id FROM content WHERE id = ${id} FOR UPDATE`)
  const read = (locale: 'en' | 'ru') =>
    req.payload.findByID({
      ...local(req),
      collection: 'content',
      id,
      locale,
      draft: true,
    })
  const en = await read('en')
  const ru = await read('ru')
  if (en.updatedAt !== ru.updatedAt) return changed()
  if (!en.title?.trim()) return null
  const sourceHash = sourceHashOf(en)
  const tracker = en.localeStatus?.find((row) => row.locale === 'ru')
  if (tracker?.status === 'current' && tracker.sourceHash === sourceHash && ru.title?.trim())
    return null
  // A removed source field needs a human decision about its existing localized counterpart.
  if ((!hasText(en.excerpt) && hasText(ru.excerpt)) || (!hasText(en.body) && hasText(ru.body)))
    return changed()
  const ids = (en.sources ?? [])
    .map((s) => (typeof s === 'number' ? s : s.id))
    .sort((a, b) => a - b)
  if (!ids.length || ids.length > 3 || new Set(ids).size !== ids.length) return invalid()
  if (db) {
    await db.execute(
      sql`SELECT id FROM sources WHERE id IN (${sql.join(
        ids.map((i) => sql`${i}`),
        sql`, `,
      )}) ORDER BY id FOR SHARE`,
    )
    await db.execute(sql`SELECT id FROM glossary ORDER BY id FOR SHARE`)
  }
  const sources = allowedSources(
    (
      await req.payload.find({
        ...local(req),
        collection: 'sources',
        where: { id: { in: ids } },
        sort: 'id',
        limit: 3,
      })
    ).docs,
  )
  if (sources.length !== ids.length) return changed()
  const glossary = async (locale: 'ru' | 'en') => {
    const result = await req.payload.find({
      ...local(req),
      collection: 'glossary',
      locale,
      sort: 'id',
      limit: 2000,
    })
    if (result.hasNextPage) return invalid()
    return result.docs
  }
  const centers = await req.payload.find({
    ...local(req),
    collection: 'rescue-centers',
    locale: 'en',
    draft: true,
    select: { name: true, address: true },
    limit: 4000,
  })
  const species = await req.payload.find({
    ...local(req),
    collection: 'species',
    locale: 'en',
    draft: true,
    select: { latin: true },
    limit: 2000,
  })
  if (centers.hasNextPage || species.hasNextPage) return invalid()
  const names = [
    ...centers.docs.flatMap((c) => [c.name, c.address]),
    ...species.docs.map((s) => s.latin),
  ].filter((name): name is string => !!name?.trim())
  const memory = buildMemory(await glossary('en'), await glossary('ru'), names)
  const segments = segmentsOf(en).map((s) => ({ ...s, hints: hintsFor(s.text, memory) }))
  if (JSON.stringify(segments).length > 200000) return invalid()
  const revision = digest([id, en.updatedAt, sourceHash, sourceHashOf(ru), memory, sources])
  return { en, ru, sourceHash, memory, input: { revision, segments, sources } }
}
type Context = NonNullable<Awaited<ReturnType<typeof contextFor>>>

function validate(ctx: Context, candidate: Submission) {
  const { input, memory, en, ru } = ctx
  if (input.revision !== candidate.revision) return changed()
  const { segments, snapshots } = candidate
  if (segments.length !== input.segments.length || snapshots.length !== input.sources.length)
    return invalid()
  const now = Date.now()
  const sources = input.sources.map(({ id, url }, i) => {
    const snapshot = snapshots[i]
    if (snapshot.sourceId !== id || snapshot.url !== url) return changed()
    const age = now - Date.parse(snapshot.checkedAt)
    if (age < -60_000 || age > 86_400_000) return changed()
    return { sourceId: id, url, checkedAt: snapshot.checkedAt, hash: digest(snapshot.text) }
  })
  if (!segments.some((s) => /[А-Яа-яЁё]/u.test(s.text))) return invalid()
  const diff = Object.fromEntries(
    input.segments.map(({ id, text }, i) => {
      const replacement = segments[i]
      const snap = snapshots.find((s) => s.sourceId === replacement.sourceId)
      if (replacement.id !== id || !snap?.text.includes(replacement.quote)) return invalid()
      checkSegment(text, replacement.text, memory)
      return [id, { from: text, to: replacement.text }]
    }),
  )
  const data = applySegments(
    en,
    segments.map(({ id, text }) => ({ id, text })),
  )
  if (sourceHashOf(ru) === sourceHashOf(data)) return invalid()
  return {
    data,
    diff,
    sources,
    confidence: Math.min(...input.sources.map((s) => s.trustLevel ?? 0)),
  }
}

async function pending(req: PayloadRequest, id: number) {
  const result = await req.payload.find({
    ...local(req),
    collection: 'agent-proposals',
    limit: 1,
    where: {
      and: [
        { proposalType: { equals: 'stale_translation' } },
        { targetId: { equals: String(id) } },
        { status: { in: ['pending', 'approved'] } },
      ],
    },
  })
  return result.totalDocs > 0
}

export async function prepareTranslation(req: PayloadRequest, id: number) {
  if (await pending(req, id)) return null
  return (await contextFor(req, id))?.input ?? null
}

export async function enqueueTranslation(
  req: PayloadRequest,
  id: number,
  runId: number,
  candidate: Submission,
) {
  const tx = await req.payload.db.beginTransaction()
  if (!tx) throw new ReviewError('transactions_required', 503)
  req.transactionID = tx
  try {
    const db = await transaction(req)
    await db.execute(sql`SELECT id FROM agent_runs WHERE id = ${runId} FOR UPDATE`)
    const run = await req.payload.findByID({ ...local(req), collection: 'agent-runs', id: runId })
    const logs = run.logs
    if (
      run.agentName !== 'translator' ||
      run.status !== 'running' ||
      !logs ||
      typeof logs !== 'object' ||
      Array.isArray(logs) ||
      logs.ownerId !== req.user?.id
    )
      return invalid()
    const ctx = await contextFor(req, id)
    let proposalId: number | null = null
    if (ctx && !(await pending(req, id))) {
      const { diff, sources, confidence } = validate(ctx, candidate)
      const doc = await req.payload.create({
        ...local(req),
        collection: 'agent-proposals',
        context: { ...req.context, [TRANSLATION_QUEUE]: true },
        data: {
          summary: 'EN → RU · ' + ctx.en.slug,
          proposalType: 'stale_translation',
          status: 'pending',
          targetCollection: 'content',
          targetId: String(id),
          diff,
          evidence: {
            format: 'translation-v1',
            sourceHash: ctx.sourceHash,
            candidate,
            sources,
            claims: candidate.segments.map(({ id, sourceId, quote }) => ({
              field: id,
              sourceId,
              quote,
            })),
            hints: ctx.input.segments
              .filter((s) => s.hints.length)
              .map(({ id, hints }) => ({ id, hints })),
          },
          confidence,
          sources: sources.map((s) => s.sourceId),
          agentRun: runId,
        },
      })
      proposalId = doc.id
    }
    await req.payload.db.commitTransaction(tx)
    return { proposalId }
  } catch (error) {
    await req.payload.db.rollbackTransaction(tx)
    throw error
  } finally {
    delete req.transactionID
  }
}

/** Inside reviewProposal's transaction, after locking the proposal and checking expectedUpdatedAt. */
export async function reviewTranslation(
  req: PayloadRequest,
  doc: AgentProposal,
  action: ReviewRequest,
) {
  const evidence =
    doc.evidence && typeof doc.evidence === 'object' && !Array.isArray(doc.evidence)
      ? doc.evidence
      : {}
  const history = Array.isArray(evidence.reviewHistory) ? evidence.reviewHistory : []
  const apply = action.action === 'apply'
  if (action.action === 'edit' || !req.user) return invalid()
  if (
    apply
      ? doc.status !== 'approved'
      : doc.status !== 'pending' && !(action.action === 'reject' && doc.status === 'approved')
  )
    return changed()
  const id = Number(doc.targetId)
  if (action.action !== 'reject') {
    if (
      evidence.format !== 'translation-v1' ||
      doc.targetCollection !== 'content' ||
      !Number.isSafeInteger(id) ||
      id < 1
    )
      return invalid()
    const ctx = await contextFor(req, id)
    if (!ctx || ctx.sourceHash !== evidence.sourceHash) return changed()
    const parsed = submission.safeParse(evidence.candidate)
    if (!parsed.success) return invalid()
    const { diff, data, sources, confidence } = validate(ctx, parsed.data)
    if (
      !isDeepStrictEqual(doc.diff, diff) ||
      !isDeepStrictEqual(sources, evidence.sources) ||
      confidence !== doc.confidence ||
      !isDeepStrictEqual(
        doc.sources.map((s) => (typeof s === 'number' ? s : s.id)).sort((a, b) => a - b),
        sources.map((s) => s.sourceId),
      )
    )
      return invalid()
    if (apply) {
      const last = history.at(-1)
      if (
        !last ||
        typeof last !== 'object' ||
        Array.isArray(last) ||
        last.action !== 'approve' ||
        last.revision !== parsed.data.revision
      )
        return invalid()
      const draft = await req.payload.update({
        ...local(req),
        collection: 'content',
        id,
        locale: 'ru',
        draft: true,
        data: {
          ...data,
          _status: 'draft',
          provenance: {
            aiTranslated: true,
            aiAssisted: false,
            aiChecked: false,
            humanReviewed: false,
            reviewedAt: null,
            reviewedBy: null,
          },
        },
      })
      if (
        draft._status !== 'draft' ||
        draft.translationStatus !== 'current' ||
        !draft.provenance?.aiTranslated
      )
        return changed()
    }
  }
  const status = apply ? 'applied' : action.action === 'approve' ? 'approved' : 'rejected'
  const result = await req.payload.update({
    ...local(req),
    collection: 'agent-proposals',
    id: doc.id,
    context: { ...req.context, [apply ? APPLY_PROPOSAL : REVIEW_PROPOSAL]: true },
    data: {
      status,
      reviewerNotes: action.notes,
      evidence: {
        ...evidence,
        ...(apply && { appliedTargetId: id }),
        reviewHistory: [
          ...history,
          {
            action: action.action,
            actorId: req.user.id,
            at: new Date().toISOString(),
            notes: action.notes,
            revision:
              action.action === 'reject' ? null : submission.parse(evidence.candidate).revision,
          },
        ],
      },
    },
  })
  return { status: result.status, targetId: result.targetId }
}

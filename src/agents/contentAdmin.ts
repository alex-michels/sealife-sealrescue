import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { rich } from '../content/rich'
import { AgentError, type AgentCMSClient } from './cmsClient'
import type { SourceSnapshot } from './researcherContract'
import { newsSignal, prepareResearcherNews } from './researcherNews'
import { allowedSources, type ResearchSource } from './sourcePolicy'

const id = z.int().positive()
const singleSource = z.tuple([id])
const draft = z.object({
  id,
  type: z.literal('news'),
  _status: z.literal('draft'),
  publishedAt: z.null().optional(),
  topics: z.tuple([]).nullish(),
  title: z.string(),
  slug: z.string(),
  excerpt: z.string(),
  body: z.unknown(),
  sources: singleSource,
  crossLink: z.object({ rescueCenter: id }),
})

/** Never replace a newsroom edit. Recheck under the server's content lock before applying. */
export function assertNewsStub(
  input: unknown,
  expected: {
    id: number
    parentId: number
    eventDate: string
    name: string
    quote: string
    sourceId: number
    centerId: number
  },
): void {
  const record = draft.safeParse(input).data
  if (
    !record ||
    record.id !== expected.id ||
    record.slug !== `rescue-news-${expected.eventDate}-${expected.parentId}` ||
    record.title !== `${expected.name} · ${expected.eventDate}` ||
    record.excerpt !== expected.quote ||
    record.crossLink.rescueCenter !== expected.centerId ||
    record.sources[0] !== expected.sourceId ||
    !isDeepStrictEqual(record.body, rich([expected.quote]))
  )
    throw new AgentError('news_stub_changed')
}

// Keep the full diff and evidence for exact comparison with the reconstructed signal.
const applied = z.object({
  id,
  status: z.literal('applied'),
  proposalType: z.literal('news_draft'),
  targetCollection: z.literal('content'),
  targetId: z.string(),
  summary: z.string().min(1).max(240),
  confidence: z.number().min(0).max(1),
  sources: singleSource,
  diff: z.looseObject({ eventDate: z.looseObject({ to: z.iso.date() }) }),
  evidence: z.looseObject({
    kind: z.literal('researcher-news'),
    appliedTargetId: id,
    centerId: id,
    sources: z.tuple([
      z.looseObject({
        checkedAt: z.iso.datetime(),
        snapshotHash: z.string().regex(/^[a-f0-9]{64}$/),
      }),
    ]),
    reviewHistory: z.array(z.unknown()).min(2).max(100),
  }),
})
const decision = z.object({ actorId: id, at: z.iso.datetime(), diff: z.unknown() })
const center = z.object({
  id,
  name: z.string(),
  slug: z.string().nullish(),
  country: z.string().nullish(),
  website: z.string().nullish(),
})
const result = z.strictObject({ proposalId: id.nullable() })

async function enqueue(
  client: AgentCMSClient,
  parentId: number,
  runId: number,
  fetchSource: (source: ResearchSource) => Promise<SourceSnapshot>,
) {
  const parent = applied.parse(await client.request(`/api/agent-proposals/${parentId}?depth=0`))
  const { appliedTargetId, reviewHistory, ...evidence } = parent.evidence
  if (parent.id !== parentId || parent.targetId !== String(appliedTargetId))
    throw new AgentError('unexpected_target')
  const { centerId } = evidence
  const [citation] = evidence.sources
  const [sourceId] = parent.sources
  const eventDate = parent.diff.eventDate.to
  const content = await client.request(
    `/api/content/${appliedTargetId}?draft=true&locale=en&depth=0&fallback-locale=none`,
  )
  const { updatedAt } = z.object({ updatedAt: z.iso.datetime() }).parse(content)
  const target = center.parse(
    await client.request(`/api/rescue-centers/${centerId}?draft=true&locale=en&depth=0`),
  )
  assertNewsStub(content, {
    id: appliedTargetId,
    parentId,
    eventDate,
    name: target.name,
    quote: parent.summary,
    sourceId,
    centerId,
  })
  const [source] = allowedSources(await client.selectedSources([sourceId]))
  if (!source) throw new AgentError('source_not_allowlisted')
  const output = {
    schemaVersion: 1,
    proposalType: parent.proposalType,
    locale: 'en',
    targetId: String(centerId),
    sourceId,
    quote: parent.summary,
    eventDate,
    snapshotHash: citation.snapshotHash,
    confidence: parent.confidence,
  }
  const original = () => newsSignal(output, target, source, citation.checkedAt, new Date())
  const signal = original()
  const approval = decision
    .extend({
      action: z.literal('approve'),
      signalHash: z.literal(signal.evidence.signalHash),
    })
    .parse(reviewHistory.at(-2))
  const application = decision.extend({ action: z.literal('apply') }).parse(reviewHistory.at(-1))
  if (
    signal.confidence !== parent.confidence ||
    !isDeepStrictEqual(evidence, signal.evidence) ||
    !isDeepStrictEqual(parent.diff, signal.diff) ||
    !isDeepStrictEqual(approval.diff, signal.diff) ||
    !isDeepStrictEqual(application.diff, signal.diff)
  )
    throw new AgentError('news_signal_changed')

  const snapshot = await fetchSource(source)
  // A fresh fetch does not extend the validity of the original editor-approved observation.
  original()
  if (
    Date.parse(snapshot.checkedAt) < Date.parse(citation.checkedAt) ||
    !prepareResearcherNews(output, { target, sources: [source], snapshots: [snapshot] })
  )
    throw new AgentError('news_snapshot_changed')
  return result.parse(
    await client.request(`/api/content-admin/${parentId}`, 'POST', {
      runId,
      checkedAt: snapshot.checkedAt,
      snapshotHash: citation.snapshotHash,
      expectedUpdatedAt: updatedAt,
    }),
  ).proposalId
}

export async function runContentAdmin(
  client: AgentCMSClient,
  parentId: number,
  fetchSource: (source: ResearchSource) => Promise<SourceSnapshot>,
): Promise<{ runId: number; proposalId: number | null }> {
  if (!id.safeParse(parentId).success) throw new AgentError('invalid_parent')
  const ownerId = await client.authenticate()
  const runId = await client.create('agent-runs', {
    agentName: 'content_admin',
    status: 'running',
    startedAt: new Date().toISOString(),
    cost: 0,
    logs: { ownerId, parentId },
  })
  let proposalId: number | null
  try {
    proposalId = await enqueue(client, parentId, runId, fetchSource)
  } catch {
    // The CMS may already have committed a POST when its response was lost. Never replay it.
    await client
      .finishRun(runId, {
        status: 'failed',
        finishedAt: new Date().toISOString(),
        logs: { ownerId, parentId, proposalId: null },
      })
      .catch(() => undefined)
    throw new AgentError(`run_${runId}_failed_check_queue`)
  }
  return { runId, proposalId }
}

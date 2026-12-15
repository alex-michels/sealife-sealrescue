import { AgentCMSClient, AgentError } from './cmsClient'
import { prepareResearcherProposal, type SourceSnapshot } from './researcherContract'

import type { ResearcherBilling } from './researcherBilling'
import { prepareResearcherNews } from './researcherNews'
import type { ResearchSource } from './sourcePolicy'

export interface ResearchResult {
  news?: { target: Record<string, unknown> | null; sources: readonly ResearchSource[] }
  output: unknown
  /** Trusted worker input, never extracted from the model response. */
  snapshots: readonly SourceSnapshot[]
}

export interface WriteResult {
  runId: number
  proposalId: number | null
  outcome: 'queued' | 'abstained'
}

/** One bounded run. Only the offline, already-fetched import has no provider charges. */
export async function runResearcher(
  client: AgentCMSClient,
  research: () => Promise<ResearchResult>,
  now: () => Date = () => new Date(),
  metering?: { billing: ResearcherBilling; key: string },
): Promise<WriteResult> {
  await client.authenticate()
  const billing = metering?.billing
  if (metering) await metering.billing.reserve(metering.key)
  let runId: number | undefined
  let proposalId: number | null = null
  try {
    runId = await client.create('agent-runs', {
      agentName: 'researcher',
      status: 'running',
      startedAt: now().toISOString(),
      proposalsCreated: 0,
      logs: { event: 'started', accounting: billing?.audit().accounting },
    })
    let result: ResearchResult
    try {
      result = await research()
    } finally {
      // Settlement is independent of validation, queue writes and audit availability.
      await billing?.finish()
    }
    let proposal
    try {
      proposal = result.news
        ? prepareResearcherNews(
            result.output,
            { ...result.news, snapshots: result.snapshots },
            now(),
          )
        : prepareResearcherProposal(result.output, result.snapshots, now())
    } catch {
      throw new AgentError('invalid_researcher_output')
    }
    if (proposal) {
      proposalId = await client.create('agent-proposals', {
        ...proposal,
        // News stores only the short extract and the hash of the full snapshot.
        evidence: result.news
          ? proposal.evidence
          : {
              ...(proposal.evidence as Record<string, unknown>),
              ...(billing ? { kind: 'researcher-center' } : {}),
              snapshots: result.snapshots.filter((snapshot) =>
                proposal.sources.includes(snapshot.sourceId),
              ),
            },
        agentRun: runId,
      })
    }
    const outcome = proposalId === null ? 'abstained' : 'queued'
    const { cost, accounting } = billing?.audit() ?? {}
    await client.finishRun(runId, {
      cost,
      status: 'success',
      finishedAt: now().toISOString(),
      proposalsCreated: proposalId === null ? 0 : 1,
      logs: { event: outcome, proposalId, accounting },
    })
    return { runId, proposalId, outcome }
  } catch {
    if (runId === undefined) {
      // CMS creation failed before any provider call. Keep the UTC job key.
      await billing?.finish()
      throw new AgentError('researcher_start_failed')
    }
    const { cost, accounting } = billing?.audit() ?? {}
    // Never persist model output, source text, exception messages or HTTP response bodies in logs.
    // A failed POST can have committed remotely: report uncertainty, never blindly retry it.
    try {
      await client.finishRun(runId, {
        cost,
        status: 'failed',
        finishedAt: now().toISOString(),
        proposalsCreated: proposalId === null ? 0 : 1,
        logs: { event: 'run_failed', proposalId, accounting, reconciliationRequired: true },
      })
    } catch {
      throw new AgentError(`run_${runId}_audit_unavailable_check_queue`)
    }
    throw new AgentError(`run_${runId}_failed_check_queue`)
  }
}

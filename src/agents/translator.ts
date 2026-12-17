import type { AgentCMSClient } from './cmsClient'
import type { ResearchSource } from './sourcePolicy'
import type { SourceSnapshot } from './researcherContract'
import type { TranslationCandidate, TranslationInput } from './translationModel'
import { enqueueRequest, enqueueResult, translationInput } from './translationContract'
import { allowedSources } from './sourcePolicy'
import { AgentError } from './cmsClient'

type Options = {
  fetchSource: (source: ResearchSource) => Promise<SourceSnapshot>
  translate: (input: TranslationInput) => Promise<TranslationCandidate | null>
}

/** The worker only reads an approved scope and submits proposals. No CMS credentials reach the model. */
export async function runTranslator(client: AgentCMSClient, id: number, options: Options) {
  if (!Number.isSafeInteger(id) || id < 1) throw new AgentError('invalid_target')
  await client.authenticate()
  const runId = await client.create('agent-runs', { agentName: 'translator', status: 'running' })
  const path = '/api/agent-proposals/translate/' + id
  const finish = async (
    event: 'queued' | 'skipped' | 'abstained',
    proposalId: number | null = null,
  ) => {
    await client.finishRun(runId, { status: 'success', logs: { event, targetId: id, proposalId } })
    return { runId, event, proposalId }
  }
  try {
    const input = translationInput.parse(await client.request(path))
    if (!input) return await finish('skipped')
    const sources = allowedSources(input.sources)
    if (sources.length !== input.sources.length) throw new AgentError('source_not_allowlisted')
    const snapshots = []
    for (const source of sources) {
      const snapshot = await options.fetchSource(source)
      if (snapshot.sourceId !== source.id || snapshot.url !== source.url)
        throw new AgentError('source_changed')
      snapshots.push({ ...snapshot, text: snapshot.text.slice(0, 10000) })
    }
    const result = await options.translate({
      segments: input.segments,
      sources: snapshots.map(({ sourceId: id, text }) => ({ id, text })),
    })
    if (!result) return await finish('abstained')
    const body = enqueueRequest.parse({
      runId,
      candidate: { revision: input.revision, segments: result.segments, snapshots },
    })
    const { proposalId } = enqueueResult.parse(await client.request(path, 'POST', body))
    return await finish(proposalId ? 'queued' : 'skipped', proposalId)
  } catch {
    // A timeout after a POST is ambiguous. Never automatically repeat a write.
    await client
      .finishRun(runId, {
        status: 'failed',
        logs: { event: 'interrupted', targetId: id, proposalId: null },
      })
      .catch(() => undefined)
    throw new AgentError('translator_failed')
  }
}

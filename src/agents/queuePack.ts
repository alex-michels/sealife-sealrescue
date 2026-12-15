import { z } from 'zod'
import { AgentCMSClient, AgentError } from './cmsClient'
import { citations, entrySchema, fingerprint, packProposal, type Entry } from './editorialPack'

const doc = z.object({ id: z.number().int().positive(), diff: z.unknown().optional() })
const list = z.object({ docs: z.array(doc).max(1) })

/** Sequential, manually triggered, and safe to resume after inspecting an interrupted POST. */
export async function queuePack(client: AgentCMSClient, entries: Entry[]) {
  for (const entry of entries)
    packProposal(
      entry,
      citations(entry).map((_, i) => i + 1),
    )
  await client.authenticate()
  const runId = await client.create('agent-runs', {
    agentName: 'content_admin',
    status: 'running',
    startedAt: new Date().toISOString(),
    proposalsCreated: 0,
    logs: { event: 'editorial-pack' },
  })
  let created = 0
  let skipped = 0
  const known = new Map<string, number>()
  async function lookup(
    collection: 'agent-proposals' | 'sources',
    field: 'summary' | 'url',
    value: string,
  ) {
    const query = new URLSearchParams({
      [`where[${field}][equals]`]: value,
      limit: '2',
      depth: '0',
    })
    const response = await client.request(`/api/${collection}?${query}`)
    return list.parse(response).docs[0]
  }
  try {
    for (const entry of entries) {
      const refs = citations(entry)
      const { summary } = packProposal(
        entry,
        refs.map((_, i) => i + 1),
      )
      const existing = await lookup('agent-proposals', 'summary', summary)
      if (existing) {
        const saved = z
          .strictObject({ editorialEntry: z.strictObject({ from: z.null(), to: entrySchema }) })
          .parse(existing.diff)
        if (fingerprint(saved.editorialEntry.to) !== fingerprint(entry))
          throw new AgentError('conflicting_entry')
        skipped++
        continue
      }
      const ids: number[] = []
      for (const { url } of refs) {
        let id = known.get(url) ?? (await lookup('sources', 'url', url))?.id
        if (!id) {
          const createdSource = await client.request('/api/sources', 'POST', {
            url,
            type: 'manual',
            trustLevel: 0,
          })
          id = z.object({ doc }).parse(createdSource).doc.id
        }
        known.set(url, id)
        ids.push(id)
      }
      await client.create('agent-proposals', { ...packProposal(entry, ids), agentRun: runId })
      created++
    }
    await client.finishRun(runId, {
      status: 'success',
      proposalsCreated: created,
      finishedAt: new Date().toISOString(),
      logs: { event: 'queued', skipped },
    })
    return { runId, created, skipped }
  } catch {
    await client.finishRun(runId, {
      status: 'failed',
      proposalsCreated: created,
      finishedAt: new Date().toISOString(),
      logs: { event: 'interrupted', reconciliationRequired: true },
    })
    throw new AgentError(`run_${runId}_failed_check_queue`)
  }
}

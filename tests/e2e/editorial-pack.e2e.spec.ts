import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { getPayload } from 'payload'
import config from '../../src/payload.config'
import { AgentCMSClient } from '../../src/agents/cmsClient'
import { queuePack } from '../../src/agents/queuePack'
import { entrySchema, readPack } from '../../src/agents/editorialPack'
import article from '../../docs/editorial/drafts/antarctic-fur-seal-family-calls.json'
import species from '../../docs/editorial/quizzes/guess-the-seal.json'
import myths from '../../docs/editorial/quizzes/seal-myths.json'
import centers from '../../docs/rescue-centers/candidates.json'

test('editorial pack · real agent key queues once, without trusting sources or writing content', async () => {
  test.setTimeout(120000)
  const payload = await getPayload({ config })
  const apiKey = randomUUID()
  const actor = await payload.create({
    collection: 'users',
    data: {
      role: 'agent',
      email: randomUUID() + '@test.local',
      password: randomUUID(),
      enableAPIKey: true,
      apiKey,
    },
  })
  const sources: number[] = [],
    proposals: number[] = [],
    runs: number[] = []
  try {
    // Track only the records created by this run, including interrupted requests.
    const client = new AgentCMSClient('http://localhost:3000', apiKey, async (url, init) => {
      const response = await fetch(url, init)
      if (init?.method === 'POST' && response.ok) {
        const { doc } = await response.clone().json()
        const path = new URL(String(url)).pathname
        if (path === '/api/sources') sources.push(doc.id)
        else if (path === '/api/agent-proposals') proposals.push(doc.id)
        else if (path === '/api/agent-runs') runs.push(doc.id)
        else throw Error('Unexpected collection')
      }
      return response
    })
    const entries = [article, centers[0], myths, species].map((entry) => entrySchema.parse(entry))
    const result = await queuePack(client, entries)
    expect(result.created + result.skipped).toBe(entries.length)
    if (process.env.CI) expect(result.created).toBe(entries.length)
    expect(await queuePack(client, entries)).toMatchObject({ created: 0, skipped: entries.length })
    for (const id of proposals) {
      const proposal = await payload.findByID({ collection: 'agent-proposals', id, depth: 0 })
      expect(proposal.status).toBe('pending')
      expect(proposal.agentRun).toBe(result.runId)
      expect(entries).toContainEqual(readPack(proposal).entry)
    }
    for (const id of sources) {
      const source = await payload.findByID({ collection: 'sources', id })
      expect(source.trustLevel).toBe(0)
    }
  } finally {
    for (const id of proposals) await payload.delete({ collection: 'agent-proposals', id })
    for (const id of sources) await payload.delete({ collection: 'sources', id })
    for (const id of runs) await payload.delete({ collection: 'agent-runs', id })
    await payload.delete({ collection: 'users', id: actor.id })
  }
})

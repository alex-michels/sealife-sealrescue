import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import type { Payload } from 'payload'
import { z } from 'zod'
import { locales } from '../i18n/config'
import { siteIds } from '../site/config'
import { indexName, type IndexRequest } from './client'
import { indexBatches } from './catalog'

const started = z.object({ taskUid: z.int().nonnegative() })
const state = z.object({
  uid: z.int().nonnegative(),
  status: z.enum(['enqueued', 'processing', 'succeeded', 'failed', 'canceled']),
})

async function commit(
  request: IndexRequest,
  path: string,
  method: 'POST' | 'PATCH' | 'DELETE',
  body?: unknown,
) {
  const { taskUid } = started.parse(await request(path, method, body))
  const end = Date.now() + 120000
  for (;;) {
    const progress = state.parse(await request('/tasks/' + taskUid, 'GET'))
    if (progress.uid !== taskUid || progress.status === 'failed' || progress.status === 'canceled')
      throw Error('Search task rejected')
    if (progress.status === 'succeeded') return
    if (Date.now() > end) throw Error('Search task timeout')
    await wait(125)
  }
}

/** Build four isolated indexes. The only activation step swaps all pairs at once. */
export async function rebuild(payload: Payload, request: IndexRequest) {
  const swaps: { indexes: [string, string] }[] = []
  const scratch: string[] = []
  const counts: Record<string, number> = {}
  const run = randomUUID().replaceAll('-', '')
  const marker = 'generation_' + run
  let cleanupFailed = false
  try {
    for (const site of siteIds) {
      for (const locale of locales) {
        const scope = { site, locale }
        const active = indexName(scope)
        const previous = await request('/indexes/' + active, 'GET')
        if (previous === null)
          await commit(request, '/indexes', 'POST', { uid: active, primaryKey: 'id' })
        else z.object({ uid: z.literal(active), primaryKey: z.literal('id') }).parse(previous)
        const fresh = active + '_stage_' + run
        const base = '/indexes/' + fresh
        await commit(request, '/indexes', 'POST', { uid: fresh, primaryKey: 'id' })
        scratch.push(fresh)
        await commit(request, base + '/settings', 'PATCH', {
          searchableAttributes: ['title', 'body'],
          displayedAttributes: ['id'],
          pagination: { maxTotalHits: 100 },
        })
        counts[active] = 0
        for await (const docs of indexBatches(payload, scope)) {
          if (!docs.length) continue
          await commit(request, base + '/documents', 'POST', docs)
          counts[active] += docs.length
        }
        if (!counts[active]) throw Error('No searchable pages')
        // Not searchable. This marker has neither title nor body.
        await commit(request, base + '/documents', 'POST', [{ id: marker }])
        swaps.push({ indexes: [active, fresh] })
      }
    }
    started.parse(await request('/swap-indexes', 'POST', swaps))
    // A scoped key cannot inspect a global swap task (Meilisearch #4103).
    // Confirm the new generation under each permanent name using the same scoped key.
    const end = Date.now() + 60000
    for (const {
      indexes: [active],
    } of swaps) {
      for (;;) {
        const result = await request('/indexes/' + active + '/documents/' + marker, 'GET')
        if (z.object({ id: z.literal(marker) }).safeParse(result).success) break
        if (result !== null || Date.now() > end) throw Error('Search activation not confirmed')
        await wait(250)
      }
    }
  } finally {
    // Only delete the random staging names created by this invocation, never a production alias.
    for (const name of scratch) {
      try {
        await commit(request, '/indexes/' + name, 'DELETE')
      } catch {
        cleanupFailed = true
      }
    }
  }
  if (cleanupFailed) throw Error('Review temporary indexes')
  return counts
}

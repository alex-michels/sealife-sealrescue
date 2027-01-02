import { describe, it, expect, vi } from 'vitest'
import { AgentCMSClient } from '@/agents/cmsClient'
import { queuePack } from '@/agents/queuePack'
import { entrySchema, packProposal, citations, readPack } from '@/agents/editorialPack'
import type { AgentProposal } from '@/payload-types'
import { phoneLink } from '@/rescue/directory'
import centers from '../../docs/rescue-centers/candidates.json'
import article from '../../docs/editorial/drafts/antarctic-fur-seal-family-calls.json'

describe('Editorial review pack', () => {
  it('keeps reporting numbers dialable without turning research into human verification', () => {
    for (const center of centers) {
      expect(center.status).toBe('needs_check')
      if (center.phone) expect(phoneLink(center.phone), center.slug).toMatch(/^tel:\+?\d+$/)
    }
    expect(entrySchema.safeParse({ ...centers[0], phone: '0031 (0)88 27 47 780' }).success).toBe(
      false,
    )
    expect(entrySchema.safeParse({ ...centers[0], phone: '144' }).success).toBe(false)
    expect(entrySchema.safeParse({ ...centers[0], phone: undefined }).success).toBe(true)
    const dial = (slug: string) => phoneLink(centers.find((entry) => entry.slug === slug)?.phone)
    expect(dial('a-seal-stellendam')).toBe('tel:0031882747780')
    expect(dial('zeehondencentrum-pieterburen')).toBe('tel:+31595526526')
    expect(dial('the-marine-mammal-center')).toBe('tel:4152897325')
    expect(centers.find((entry) => entry.slug === 'the-marine-mammal-center')?.confidence).toBe(
      'medium',
    )
  })

  it('rejects missing evidence, unpublished fields, unsafe URLs and unmapped changes', () => {
    expect(
      entrySchema.safeParse({
        ...article,
        paragraphs: [{ ...article.paragraphs[0], sourceIds: ['unknown'] }],
      }).success,
    ).toBe(false)
    expect(entrySchema.safeParse({ ...centers[0], status: 'active' }).success).toBe(false)
    expect(entrySchema.safeParse({ ...centers[0], verifiedByHumanAt: '2026-01-01' }).success).toBe(
      false,
    )
    expect(entrySchema.safeParse({ ...centers[0], website: 'javascript:alert(0)' }).success).toBe(
      false,
    )
    expect(entrySchema.safeParse({ ...centers[0], checkedAt: '2999-01-01' }).success).toBe(false)
    expect(() =>
      packProposal(entrySchema.parse({ ...centers[0], phone: '1111111' }), [1, 2]),
    ).toThrow()
    const entry = entrySchema.parse(article)
    const proposal: AgentProposal = {
      ...packProposal(
        entry,
        citations(entry).map((_, i) => i + 1),
      ),
      id: 1,
      status: 'pending',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    }
    expect(readPack(proposal).entry).toEqual(entry)
    expect(() => readPack({ ...proposal, targetCollection: 'users' })).toThrow()
    expect(() => readPack({ ...proposal, sources: [] })).toThrow()
    expect(() => readPack({ ...proposal, diff: {} })).toThrow()
  })

  it('authenticates, queues pending only, and skips existing proposal summaries', async () => {
    const entries = [article, centers[0]].map((e) => entrySchema.parse(e))
    const actions: string[] = []
    const writes: Record<string, unknown>[] = []
    let sourceId = 10
    let repeated = false
    let index = 0
    const client = new AgentCMSClient('https://cms.example', 'test-only', async (input, init) => {
      const url = new URL(String(input))
      const method = init?.method ?? 'GET'
      actions.push(method + ' ' + url.pathname)
      if (url.pathname === '/api/users/me') return Response.json({ user: { id: 1, role: 'agent' } })
      if (method === 'GET')
        return Response.json({
          docs: repeated
            ? [{ id: 2, diff: writes.filter((p) => p.proposalType)[index++]?.diff }]
            : [],
        })
      const data = JSON.parse(String(init?.body))
      writes.push(data)
      return Response.json({ doc: { id: sourceId++ } })
    })
    expect(await queuePack(client, entries)).toMatchObject({ created: 2, skipped: 0 })
    repeated = true
    expect(await queuePack(client, entries)).toMatchObject({ created: 0, skipped: 2 })
    expect(actions.filter((a) => a === 'POST /api/agent-proposals')).toHaveLength(2)
    expect(actions.some((a) => a.endsWith('/content') || a.endsWith('/rescue-centers'))).toBe(false)
    expect(writes.filter((data) => data.url).every((data) => data.trustLevel === 0)).toBe(true)
    const proposals = writes.filter((data) => data.proposalType)
    expect(proposals.map((p) => p.targetCollection)).toEqual(['content', 'rescue-centers'])
    for (const proposal of proposals) expect(proposal).not.toHaveProperty('status')
    vi.spyOn(client, 'request').mockRejectedValueOnce(new Error('offline'))
    await expect(queuePack(client, entries)).rejects.toThrow()
  })
})

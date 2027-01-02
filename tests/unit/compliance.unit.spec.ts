// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { AgentCMSClient } from '@/agents/cmsClient'
import { auditPages, complianceReport, coverage, halfMonth } from '@/agents/complianceReport'
import { parseNpmReport, recordCompliance, summary } from '@/agents/complianceAudit'
import { counts, fixture } from '../fixtures/compliance'

describe('M3-T04 · bounded worker report', () => {
  it('covers homes, legal pages and rescue reporting without adding a content locale', () => {
    expect(auditPages).toHaveLength(30)
    expect(new Set(auditPages.map((p) => p.url)).size).toBe(30)
    expect(auditPages.filter((p) => p.locale === 'de')).toHaveLength(8)
    expect(auditPages.filter((p) => p.slug === 'report').map((p) => p.site)).toEqual([
      'sealrescue',
      'sealrescue',
    ])
    expect(halfMonth('2026-12-14T23:59:59Z')).toBe('2026-12-01')
    expect(halfMonth('2026-12-15T00:00:00Z')).toBe('2026-12-15')
    expect(halfMonth('2026-12-31T23:00:00-01:00')).toBe('2027-01-01')
  })
  it('rejects free text, incomplete inventories, invalid periods and false completeness', () => {
    const row = fixture('2026-12-14T23:59:59.000Z')
    const parse = (patch: object) => complianceReport.safeParse({ ...row, ...patch }).success
    expect(parse({})).toBe(true)
    expect(parse({ body: 'private' })).toBe(false)
    expect(parse({ sources: row.sources.slice(1) })).toBe(false)
    expect(parse({ sources: [...row.sources].reverse() })).toBe(false)
    expect(parse({ pages: [...row.pages].reverse() })).toBe(false)
    expect(parse({ dependencies: null })).toBe(false)
    expect(parse({ dependencies: null, complete: false })).toBe(true)
    expect(parse({ checkedAt: '2026-12-15T00:00:01.000Z' })).toBe(false)
    expect(parse({ checkedAt: '2026-12-14T23:59:58.000Z' })).toBe(false)
    row.pages[0].issues = ['email', 'email']
    expect(parse({})).toBe(false)
    row.pages[0].issues = ['unavailable']
    expect(parse({})).toBe(false)
    expect(coverage(row)).toBe(false)
    row.pages[0].issues = ['email']
    expect(coverage(row)).toBe(true)
    row.sources[0].digest = null
    expect(coverage(row)).toBe(false)
  })
  it('distinguishes review findings from incomplete coverage', () => {
    const row = fixture()
    row.dependencies = { ...counts, high: 1 }
    row.pages[2].issues = ['draft', 'contact']
    expect(summary(row).coverage).toBe('complete')
    expect(summary(row).findings).toHaveLength(2)
    expect(summary(row).sources[0].status).toBe('baseline')
    const prior = fixture()
    row.sources[0].digest = 'a'.repeat(64)
    row.sources[1].digest = null
    row.complete = false
    const decision = summary(row, prior)
    expect(decision.sources.map((r) => r.status).slice(0, 3)).toEqual([
      'changed',
      'unknown',
      'unchanged',
    ])
    expect(decision.coverage).toBe('partial')
  })
  it('keeps only npm severity counters and fails closed on registry errors', () => {
    const raw = (total: number, high: number) =>
      JSON.stringify({
        auditReportVersion: 2,
        metadata: { vulnerabilities: { ...counts, high, total } },
        vulnerabilities: { private: 'URL' },
      })
    expect(parseNpmReport(raw(0, 0), 0)).toEqual(counts)
    expect(parseNpmReport(raw(1, 1), 1)).toEqual({ ...counts, high: 1 })
    for (const [text, code] of [
      [raw(1, 1), 0],
      [raw(2, 1), 1],
      [raw(0, 0), 1],
      [raw(1, 1), 2],
      ['unavailable', 1],
    ] as const)
      expect(parseNpmReport(text, code)).toBeNull()
  })
  it('pins the service identity and reuses the same half month without a new scan', async () => {
    const row = fixture()
    const client = new AgentCMSClient('https://cms.example', 'fixture')
    vi.spyOn(client, 'authenticate').mockResolvedValue(71)
    const request = vi.spyOn(client, 'request').mockResolvedValue({ docs: [{ id: 2, logs: row }] })
    const create = vi.spyOn(client, 'create').mockResolvedValue(42)
    const collect = vi.fn(async () => row)
    await expect(recordCompliance(client, '72', collect)).rejects.toThrow('compliance_identity')
    expect(request).not.toHaveBeenCalled()
    await expect(recordCompliance(client, '71', collect)).resolves.toMatchObject({
      id: 2,
      reused: true,
    })
    expect(collect).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
    request.mockResolvedValueOnce({ docs: [{ id: 2, logs: { body: 'private' } }] })
    await expect(recordCompliance(client, '71', collect)).rejects.toThrow('compliance_history')
    request.mockResolvedValue({ docs: [] })
    await expect(recordCompliance(client, '71', collect)).resolves.toMatchObject({
      id: 42,
      reused: false,
    })
    expect(create).toHaveBeenCalledWith('agent-runs', {
      agentName: 'compliance',
      logs: row,
      status: 'success',
    })
    expect(create).toHaveBeenCalledTimes(1)
  })
})

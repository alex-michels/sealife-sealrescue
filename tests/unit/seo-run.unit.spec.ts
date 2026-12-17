import { afterEach, describe, expect, it, vi } from 'vitest'
import { guardSeoRun } from '@/hooks/seoRun'

const report = {
  version: 1,
  checkedAt: '2026-12-16T00:00:00.000Z',
  complete: true,
  total: 2,
  checked: 2,
  truncated: false,
  findings: [],
}
const pending = {
  agentName: 'seo',
  status: 'running',
  startedAt: report.checkedAt,
  logs: { ownerId: 1 },
}
const success = { status: 'success', logs: report }
type Input = Parameters<typeof guardSeoRun>[0]
function write(
  data: Record<string, unknown>,
  originalDoc?: Record<string, unknown>,
  role = 'agent',
) {
  return guardSeoRun({
    operation: originalDoc ? 'update' : 'create',
    data: { ...data },
    originalDoc: originalDoc ?? {},
    req: { user: { role, id: 1 } },
  } as unknown as Input)
}

afterEach(() => vi.unstubAllEnvs())
describe('M3-T03 · restricted run lifecycle', () => {
  it('pins the service identity when configured and assigns owner and time on the server', () => {
    vi.stubEnv('SEO_AGENT_USER_ID', '2')
    const data = { agentName: 'seo', status: 'running', cost: 5, proposalsCreated: 2 }
    expect(() => write(data)).toThrow('restricted')
    vi.stubEnv('SEO_AGENT_USER_ID', '1')
    expect(write(data)).toMatchObject({
      startedAt: expect.any(String),
      logs: { ownerId: 1 },
      cost: 0,
      proposalsCreated: 0,
    })
    expect(() => write({ ...data, logs: { ownerId: 1 } })).toThrow('restricted')
    expect(() => write({ ...data, ...success })).toThrow('restricted')
  })
  it('allows only the initiating agent to finalize and never to rewrite a closed report', () => {
    vi.stubEnv('SEO_AGENT_USER_ID', '1')
    expect(write(success, pending)).toMatchObject({
      ...success,
      startedAt: report.checkedAt,
      finishedAt: expect.any(String),
    })
    expect(write({ status: 'failed' }, pending)).toMatchObject({ status: 'failed', logs: null })
    expect(() => write(success, { ...pending, logs: { ownerId: 2 } })).toThrow('restricted')
    expect(() => write(success, { ...pending, ...success })).toThrow('restricted')
    expect(() => write({ status: 'running' }, pending)).toThrow('restricted')
    expect(() => write(success, pending, 'translator')).toThrow('restricted')
    expect(() => write({ agentName: 'researcher' }, pending, 'editor')).toThrow('restricted')
    expect(() => write({ agentName: 'seo' }, { agentName: 'researcher' }, 'agent')).toThrow(
      'restricted',
    )
  })
  it('rejects malformed, mislabeled and incomplete success data and preserves other agents', () => {
    vi.stubEnv('SEO_AGENT_USER_ID', '1')
    expect(() => write({ ...success, logs: { ...report, secret: 'value' } }, pending)).toThrow(
      'Invalid',
    )
    expect(() => write({ ...success, logs: { ...report, complete: false } }, pending)).toThrow(
      'Invalid',
    )
    expect(() => write({ ...success, status: 'failed' }, pending)).toThrow('Invalid')
    expect(() => write({ status: 'success' }, pending)).toThrow('Invalid')
    const other = { agentName: 'researcher', logs: { event: 'started' } }
    expect(write(other)).toEqual(other)
  })
})

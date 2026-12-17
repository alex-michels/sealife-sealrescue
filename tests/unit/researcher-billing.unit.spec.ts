import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { AgentCMSClient, AgentError } from '@/agents/cmsClient'
import {
  readResearcherPricing,
  ResearcherBilling,
  researcherJobKey,
} from '@/agents/researcherBilling'
import { runLiveResearcher } from '@/agents/researcherGraph'
import { researcherModel, tavilySearch } from '@/agents/researcherProviders'
import { researcherNewsJSONSchema } from '@/agents/researcherNews'

// Synthetic rates, deliberately unrelated to a billable deployment.
const rates = {
  model: 'fixture',
  contextTokens: 10000,
  inputPerMillion: '1.01',
  cachedInputPerMillion: '0.25',
  outputPerMillion: '2',
  searchPerCredit: '0.001',
}
const env = {
  RESEARCHER_MODEL: 'fixture',
  RESEARCHER_DAILY_USD: '1.000001',
  RESEARCHER_PRICING: JSON.stringify(rates),
}
const pricing = readResearcherPricing(env)
const now = new Date()
const checkedAt = now.toISOString()
const day = checkedAt.slice(0, 10)
const key = 'a'.repeat(64)
const job = { query: 'Check the centre', targetId: 101, sourceIds: [1] }
const source = {
  id: 1,
  type: 'official' as const,
  url: 'https://centre.example/updates',
  trustLevel: 0.98,
}
const quote = 'On ' + day + ', Harbour Rescue Centre released two seals.'
const text = quote + ' Additional text outside the cited passage.'
const lead = {
  schemaVersion: 1,
  proposalType: 'news_draft',
  locale: 'en',
  targetId: '101',
  sourceId: 1,
  eventDate: day,
  quote,
  snapshotHash: createHash('sha256').update(text).digest('hex'),
  confidence: 0.98,
}
const consumption = {
  service_tier: 'default',
  usage: { input_tokens: 100, input_tokens_details: { cached_tokens: 30 }, output_tokens: 50 },
}
const searchResult = { usage: { credits: 1 }, results: [{ url: source.url }] }
function meter() {
  const ledger = {
    reserve: vi.fn(async ({ key }: { key: string }) => ({ key, day })),
    settle: vi.fn(async () => {}),
  }
  return { ledger, billing: new ResearcherBilling(ledger, pricing, () => now) }
}

function setup(proposal: unknown = null) {
  const { ledger, billing } = meter()
  const cms = vi.fn<typeof fetch>(async (input) => {
    const path = new URL(String(input)).pathname
    if (path === '/api/users/me') return Response.json({ user: { id: 7, role: 'agent' } })
    return Response.json({ doc: { id: path === '/api/agent-runs' ? 11 : 12 } })
  })
  const client = new AgentCMSClient('https://cms.example', 'private-api-key', cms)
  const search = vi.fn<typeof fetch>(async () => Response.json(searchResult))
  const model = vi.fn<typeof fetch>(async () =>
    Response.json({
      ...consumption,
      status: 'completed',
      output: [
        { type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ proposal }) }] },
      ],
    }),
  )
  const deps = {
    sources: async () => [source],
    target: async () => ({
      id: 101,
      name: 'Harbour Rescue Centre',
      website: 'https://centre.example/',
    }),
    fetch: vi.fn(async () => ({ sourceId: 1, url: source.url, checkedAt, text })),
    search: tavilySearch('key', billing, search),
    model: researcherModel('key', 'fixture', 'prompt', billing, model, researcherNewsJSONSchema()),
  }
  const run = () => runLiveResearcher(client, { ...job, mode: 'news' }, deps, billing)
  const body = (index: number) => JSON.parse(String(cms.mock.calls.at(index)?.[1]?.body))
  return { ledger, billing, search, model, client, cms, run, body, deps }
}

describe('M2-T10 price and budget controls', () => {
  it('reserves the uncached context plus capped output and one basic search', () => {
    expect(pricing).toMatchObject({ dailyLimitMicros: 1000001, reserveMicros: 23100 })
    for (const override of [
      { RESEARCHER_MODEL: 'other' },
      { RESEARCHER_PRICING: '' },
      { RESEARCHER_DAILY_USD: '0' },
      { RESEARCHER_DAILY_USD: '1.0000001' },
      { RESEARCHER_PRICING: JSON.stringify({ ...rates, cachedInputPerMillion: '1.02' }) },
    ]) {
      expect(() => readResearcherPricing({ ...env, ...override })).toThrow(
        'researcher_pricing_required',
      )
    }
  })
  it('deduplicates equivalent manual and scheduled jobs without dropping distinct targets', () => {
    const digest = researcherJobKey({ ...job, sourceIds: [2, 1] })
    expect(digest).toMatch(/^[a-f0-9]{64}$/)
    expect(
      researcherJobKey({ ...job, mode: 'center', sourceIds: [1, 2], query: ' Check  the centre ' }),
    ).toBe(digest)
    expect(researcherJobKey({ ...job, mode: 'news', sourceIds: [1, 2] })).not.toBe(digest)
    expect(researcherJobKey({ ...job, targetId: 102, sourceIds: [1, 2] })).not.toBe(digest)
  })
  it('guards provider order, re-entry and UTC rollover', async () => {
    const { billing, ledger } = meter()
    expect(() => billing.start('search')).toThrow('researcher_call_not_reserved')
    await billing.reserve(key)
    await expect(billing.reserve(key)).rejects.toThrow('researcher_meter_reused')
    expect(() => billing.start('model')).toThrow()
    expect(() => billing.recordModel(consumption)).toThrow()
    expect(() => billing.recordSearch(searchResult)).toThrow()
    billing.start('search')
    expect(() => billing.start('search')).toThrow()
    billing.recordSearch(searchResult)
    const late = new ResearcherBilling(ledger, pricing, () => new Date(now.getTime() + 86400000))
    await late.reserve(key)
    expect(() => late.start('search')).toThrow()
    await late.finish()
    await late.finish()
    expect(ledger.settle).toHaveBeenCalledExactlyOnceWith({ day, key }, 0)
  })
  it('charges cached, ordinary and output tokens rounding up once, and stores only a short news lead', async () => {
    const { run, ledger, body, cms } = setup(lead)
    await expect(run()).resolves.toEqual({ outcome: 'queued', runId: 11, proposalId: 12 })
    expect(ledger.reserve).toHaveBeenCalledExactlyOnceWith({
      key: researcherJobKey({ ...job, mode: 'news' }),
      reserveMicros: 23100,
      dailyLimitMicros: 1000001,
    })
    // 1000 search + ceil(70 * 1.01 + 30 * .25 + 50 * 2) = 1179 micro USD.
    expect(ledger.settle).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ day }), 1179)
    expect(body(2)).toMatchObject({
      status: 'pending',
      agentRun: 11,
      proposalType: 'news_draft',
      summary: quote,
      confidence: 0.95,
      sources: [1],
    })
    expect(body(3)).toMatchObject({
      status: 'success',
      cost: 0.001179,
      logs: {
        accounting: {
          settled: true,
          credits: 1,
          inputTokens: 100,
          cachedTokens: 30,
          outputTokens: 50,
        },
      },
    })
    expect(JSON.stringify(body(3))).not.toContain(quote)
    expect(JSON.stringify(cms.mock.calls.map((c) => c[1]?.body))).not.toContain('Additional text')
  })
  it.each(['researcher_duplicate_job', 'researcher_budget_exhausted'])(
    'prevents paid requests and duplicate CMS runs on %s',
    async (code) => {
      const { run, ledger, search, model, cms } = setup()
      ledger.reserve.mockRejectedValueOnce(new AgentError(code))
      await expect(run()).rejects.toThrow(code)
      expect(cms).toHaveBeenCalledTimes(1)
      expect(search).not.toHaveBeenCalled()
      expect(model).not.toHaveBeenCalled()
      expect(ledger.settle).not.toHaveBeenCalled()
    },
  )
  it('charges an abstention and never writes an empty proposal', async () => {
    const { run, body, cms } = setup()
    await expect(run()).resolves.toMatchObject({ outcome: 'abstained' })
    expect(cms).toHaveBeenCalledTimes(3)
    expect(body(-1)).toMatchObject({ proposalsCreated: 0, cost: 0.001179 })
  })
  it('settles zero on preflight failure and only one search when the fetch fails', async () => {
    const before = setup()
    vi.spyOn(before.client, 'create').mockRejectedValueOnce(new Error('SECRET'))
    await expect(before.run()).rejects.toThrow('researcher_start_failed')
    expect(before.ledger.settle).toHaveBeenCalledWith(expect.anything(), 0)
    const after = setup()
    after.deps.fetch.mockRejectedValueOnce(new Error('SECRET'))
    await expect(after.run()).rejects.toThrow('run_11_failed_check_queue')
    expect(after.model).not.toHaveBeenCalled()
    expect(after.body(-1)).toMatchObject({ status: 'failed', cost: 0.001 })
    expect(JSON.stringify(after.body(-1))).not.toContain('SECRET')
  })
  it('records billed tokens even for a refusal or a rejected lead', async () => {
    const first = setup()
    first.model.mockResolvedValueOnce(
      Response.json({ ...consumption, status: 'incomplete', output: [] }),
    )
    const second = setup({ ...lead, quote: 'fabricated' })
    for (const attempt of [first, second]) {
      await expect(attempt.run()).rejects.toThrow('run_11_failed_check_queue')
      expect(attempt.ledger.settle).toHaveBeenCalledWith(expect.anything(), 1179)
      expect(attempt.body(-1)).toMatchObject({
        cost: 0.001179,
        status: 'failed',
        proposalsCreated: 0,
      })
    }
  })
  it.each(['network', 'usage', 'cached', 'tier'])(
    'keeps the reservation if billing is uncertain (%s)',
    async (problem) => {
      const { run, ledger, model, body } = setup()
      if (problem === 'network') model.mockRejectedValueOnce(new Error('SECRET'))
      else
        model.mockResolvedValueOnce(
          Response.json(
            problem === 'usage'
              ? {}
              : problem === 'tier'
                ? { ...consumption, service_tier: 'priority' }
                : { ...consumption, usage: { ...consumption.usage, input_tokens: 0 } },
          ),
        )
      await expect(run()).rejects.toThrow('run_11_failed_check_queue')
      expect(model).toHaveBeenCalledTimes(1)
      expect(ledger.settle).not.toHaveBeenCalled()
      expect(body(-1)).toMatchObject({
        cost: null,
        status: 'failed',
        logs: {
          accounting: { settled: false, reservedMicros: 23100 },
          reconciliationRequired: true,
        },
      })
    },
  )
  it('reports a committed overrun separately from a lost settlement response', async () => {
    const { run, ledger, model, body, cms } = setup(lead)
    model.mockResolvedValueOnce(
      Response.json({ ...consumption, usage: { ...consumption.usage, output_tokens: 20000 } }),
    )
    ledger.settle.mockRejectedValueOnce(new AgentError('researcher_budget_overrun'))
    await expect(run()).rejects.toThrow('run_11_failed_check_queue')
    expect(ledger.settle).toHaveBeenCalledExactlyOnceWith(expect.anything(), 41079)
    expect(cms).toHaveBeenCalledTimes(3)
    expect(body(-1)).toMatchObject({
      status: 'failed',
      cost: 0.041079,
      proposalsCreated: 0,
      logs: { accounting: { settled: true, overrun: true } },
    })
  })
  it('stops on unexpected usage and does not enqueue a proposal after a failed settlement', async () => {
    const first = setup()
    first.search.mockResolvedValueOnce(Response.json({ ...searchResult, usage: { credits: 2 } }))
    await expect(first.run()).rejects.toThrow()
    expect(first.model).not.toHaveBeenCalled()
    expect(first.ledger.settle).toHaveBeenCalledWith(expect.anything(), 2000)
    const second = setup(lead)
    second.ledger.settle.mockRejectedValueOnce(new Error('unknown'))
    await expect(second.run()).rejects.toThrow()
    expect(second.cms).toHaveBeenCalledTimes(3)
    expect(second.body(-1)).toMatchObject({
      cost: 0.001179,
      logs: { accounting: { settled: false, overrun: false } },
    })
  })
})

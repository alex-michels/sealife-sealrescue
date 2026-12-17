import { createHash } from 'node:crypto'
import { z } from 'zod'
import { AgentError } from './cmsClient'
import type { ResearcherLedger } from './researcherLedger'

export const MAX_OUTPUT_TOKENS = 6000
const MILLION = 1_000_000n

// Parse decimal USD strings once. Token rates are per million tokens, search per credit.
const dollars = z
  .string()
  .regex(/^(?:0|[1-9]\d{0,6})(?:\.\d{1,6})?$/)
  .transform((value) => {
    const [whole, fraction = ''] = value.split('.')
    return BigInt(whole) * MILLION + BigInt(fraction.padEnd(6, '0'))
  })
  .refine((value) => value > 0n)

const tariff = z
  .strictObject({
    model: z.string().trim().min(1).max(128),
    contextTokens: z.int().min(MAX_OUTPUT_TOKENS).max(20_000_000),
    inputPerMillion: dollars,
    cachedInputPerMillion: dollars,
    outputPerMillion: dollars,
    searchPerCredit: dollars,
  })
  .refine((r) => r.cachedInputPerMillion <= r.inputPerMillion)
type Rates = z.infer<typeof tariff>

const modelUsage = z.object({
  service_tier: z.literal('default'),
  usage: z.object({
    input_tokens: z.int().nonnegative(),
    input_tokens_details: z.object({ cached_tokens: z.int().nonnegative() }),
    output_tokens: z.int().nonnegative(),
  }),
})
const searchUsage = z.object({ usage: z.object({ credits: z.int().positive() }) })
function safeMicros(amount: bigint) {
  if (amount > BigInt(Number.MAX_SAFE_INTEGER)) throw new AgentError('researcher_amount_too_large')
  return Number(amount)
}

function inferenceMicros(rates: Rates, input: number, output: number, cached = 0) {
  const total =
    BigInt(input - cached) * rates.inputPerMillion +
    BigInt(cached) * rates.cachedInputPerMillion +
    BigInt(output) * rates.outputPerMillion
  return (total + MILLION - 1n) / MILLION
}

export function readResearcherPricing(env: Record<string, string | undefined>) {
  try {
    const rates = tariff.parse(JSON.parse(env.RESEARCHER_PRICING ?? ''))
    if (rates.model !== env.RESEARCHER_MODEL) throw new Error()
    const dailyLimitMicros = safeMicros(dollars.parse(env.RESEARCHER_DAILY_USD))
    // Deliberately reserve the entire configured context at the uncached rate,
    // plus the maximum output. No heuristic conversion from characters to tokens.
    const reserveMicros = safeMicros(
      rates.searchPerCredit + inferenceMicros(rates, rates.contextTokens, MAX_OUTPUT_TOKENS),
    )
    return { rates, dailyLimitMicros, reserveMicros }
  } catch {
    throw new AgentError('researcher_pricing_required')
  }
}

export function researcherJobKey(job: {
  mode?: 'center' | 'news'
  query: string
  targetId: number | null
  sourceIds: number[]
}) {
  const query = job.query.normalize('NFC').trim().replace(/\s+/gu, ' ')
  return createHash('sha256')
    .update(
      JSON.stringify([
        job.mode ?? 'center',
        job.targetId,
        [...job.sourceIds].sort((a, b) => a - b),
        query,
      ]),
    )
    .digest('hex')
}

export interface UsageMeter {
  start(provider: 'search' | 'model'): void
  recordSearch(response: unknown): void
  recordModel(response: unknown): void
}

/** Single-use meter. A network failure or missing usage leaves the whole hold for reconciliation. */
export class ResearcherBilling implements UsageMeter {
  private hold?: { day: string; key: string }
  private state: 'idle' | 'ready' | 'search' | 'searched' | 'model' | 'complete' | 'closed' = 'idle'
  private uncertain = false
  private micros = 0n
  private usage: {
    credits?: number
    inputTokens?: number
    cachedTokens?: number
    outputTokens?: number
  } = {}
  private settled = false
  private overrun = false

  constructor(
    private readonly ledger: Pick<ResearcherLedger, 'reserve' | 'settle'>,
    private readonly pricing: ReturnType<typeof readResearcherPricing>,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async reserve(key: string) {
    if (this.state !== 'idle') throw new AgentError('researcher_meter_reused')
    this.state = 'closed'
    const { dailyLimitMicros, reserveMicros } = this.pricing
    this.hold = await this.ledger.reserve({ key, dailyLimitMicros, reserveMicros })
    this.state = 'ready'
  }

  start(provider: 'search' | 'model') {
    if (
      this.state !== (provider === 'search' ? 'ready' : 'searched') ||
      this.hold?.day !== this.clock().toISOString().slice(0, 10)
    )
      throw new AgentError('researcher_call_not_reserved')
    this.state = provider
    this.uncertain = true
  }

  recordSearch(response: unknown) {
    if (this.state !== 'search') throw new AgentError('researcher_unexpected_usage')
    const { credits } = searchUsage.parse(response).usage
    this.micros = BigInt(credits) * this.pricing.rates.searchPerCredit
    safeMicros(this.micros)
    this.usage = { credits }
    this.state = 'searched'
    this.uncertain = false
    if (credits !== 1) throw new AgentError('researcher_unexpected_search_cost')
  }

  recordModel(response: unknown) {
    if (this.state !== 'model') throw new AgentError('researcher_unexpected_usage')
    const {
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      input_tokens_details: { cached_tokens: cachedTokens },
    } = modelUsage.parse(response).usage
    if (cachedTokens > inputTokens) throw new AgentError('researcher_unexpected_usage')
    const total =
      this.micros + inferenceMicros(this.pricing.rates, inputTokens, outputTokens, cachedTokens)
    safeMicros(total)
    this.micros = total
    this.usage = { ...this.usage, inputTokens, outputTokens, cachedTokens }
    this.state = 'complete'
    this.uncertain = false
    if (inputTokens > this.pricing.rates.contextTokens || outputTokens > MAX_OUTPUT_TOKENS)
      throw new AgentError('researcher_unexpected_usage')
  }

  async finish() {
    if (!this.hold || this.state === 'closed') return
    this.state = 'closed'
    if (this.uncertain) throw new AgentError('researcher_usage_unknown')
    try {
      await this.ledger.settle(this.hold, safeMicros(this.micros))
      this.settled = true
    } catch (error) {
      // This response confirms the ledger recorded the charge and blocked the day.
      if (error instanceof AgentError && error.code === 'researcher_budget_overrun') {
        this.settled = true
        this.overrun = true
      }
      throw error
    }
  }

  audit() {
    return {
      cost: this.uncertain ? null : safeMicros(this.micros) / 1_000_000,
      accounting: {
        day: this.hold?.day,
        jobKey: this.hold?.key,
        reservedMicros: this.pricing.reserveMicros,
        settled: this.settled,
        overrun: this.overrun,
        ...this.usage,
      },
    }
  }
}

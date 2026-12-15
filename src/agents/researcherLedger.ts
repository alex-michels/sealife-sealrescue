import { Pool } from 'pg'
import { z } from 'zod'
import { AgentError } from './cmsClient'

const key = z.string().regex(/^[0-9a-f]{64}$/)
const day = z.iso.date()
const request = z.strictObject({
  key,
  dailyLimitMicros: z.int().positive(),
  reserveMicros: z.int().positive(),
})
const reservation = z.strictObject({ day, key })
const cost = z.int().nonnegative()

/** Worker-only budget. Each function call commits independently of Payload and of API requests. */
export class ResearcherLedger {
  private readonly pool: Pool
  private healthy = true

  constructor(connectionString: string) {
    if (!/^postgres(?:ql)?:\/\/\S+$/i.test(connectionString))
      throw new AgentError('researcher_ledger_configuration')
    this.pool = new Pool({
      connectionString,
      max: 2,
      connectionTimeoutMillis: 10_000,
      statement_timeout: 15_000,
    })
    // pg discards disconnected idle clients. Refuse new work but still attempt to settle.
    this.pool.on('error', () => {
      this.healthy = false
    })
  }

  private async query(sql: string, values: (string | number)[]): Promise<unknown> {
    try {
      const { rows } = await this.pool.query<{ result: unknown }>(sql, values)
      return rows[0]?.result
    } catch {
      // Even if a response was lost, PostgreSQL may have committed. Never release or retry.
      this.healthy = false
      throw new AgentError('researcher_ledger_unavailable')
    }
  }

  async reserve(input: z.infer<typeof request>): Promise<z.infer<typeof reservation>> {
    if (!this.healthy) throw new AgentError('researcher_ledger_unavailable')
    const parsed = request.safeParse(input)
    if (!parsed.success) throw new AgentError('researcher_invalid_reservation')
    const { key, dailyLimitMicros, reserveMicros } = parsed.data
    const result = await this.query(
      'SELECT researcher_budget.reserve($1::text, $2::bigint, $3::bigint) AS result',
      [key, dailyLimitMicros, reserveMicros],
    )
    if (result === 'duplicate') throw new AgentError('researcher_duplicate_job')
    if (result === 'exhausted') throw new AgentError('researcher_budget_exhausted')
    const date = day.safeParse(result)
    if (!date.success) throw new AgentError('researcher_ledger_unavailable')
    return { day: date.data, key }
  }

  async settle(hold: z.infer<typeof reservation>, actualMicros: number): Promise<void> {
    const parsed = reservation.safeParse(hold)
    if (!parsed.success || !cost.safeParse(actualMicros).success)
      throw new AgentError('researcher_invalid_settlement')
    const result = await this.query(
      'SELECT researcher_budget.settle($1::date, $2::text, $3::bigint) AS result',
      [parsed.data.day, parsed.data.key, actualMicros],
    )
    if (result === 'overrun') throw new AgentError('researcher_budget_overrun')
    if (result === 'missing' || result === 'conflict')
      throw new AgentError('researcher_invalid_settlement')
    if (result !== 'settled') throw new AgentError('researcher_ledger_unavailable')
  }

  async close(): Promise<void> {
    this.healthy = false
    await this.pool.end()
  }
}

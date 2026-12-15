import 'dotenv/config'
import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { AgentCMSClient, AgentError } from '../src/agents/cmsClient'
import { researchJobSchema, runLiveResearcher } from '../src/agents/researcherGraph'
import { readResearcherPricing, ResearcherBilling } from '../src/agents/researcherBilling'
import { ResearcherLedger } from '../src/agents/researcherLedger'
import { researcherNewsJSONSchema } from '../src/agents/researcherNews'
import { researcherModel, tavilySearch } from '../src/agents/researcherProviders'
import {
  extractSourceText,
  fetchSourceSnapshot,
  launchSourceBrowser,
} from '../src/agents/sourceFetcher'

async function run() {
  const [jobFile, flag] = process.argv.slice(2)
  if (!jobFile || process.argv.length > 4 || (flag && flag !== '--estimate'))
    throw new AgentError('invalid_job_arguments')
  const job = researchJobSchema.parse(JSON.parse(await readFile(jobFile, 'utf8')))
  const pricing = readResearcherPricing(process.env)
  if (flag === '--estimate') {
    // Offline validation. Do not query the CMS or expose the job text.
    const { dailyLimitMicros, reserveMicros } = pricing
    return { dailyLimitMicros, reserveMicros, fitsEmptyDay: reserveMicros <= dailyLimitMicros }
  }
  const client = new AgentCMSClient(
    process.env.AGENT_CMS_URL ?? '',
    process.env.RESEARCHER_API_KEY ?? '',
  )
  const news = job.mode === 'news'
  const instructions = await readFile(
    new URL(
      news ? '../docs/agents/researcher-news-prompt.md' : '../docs/agents/researcher-prompt.md',
      import.meta.url,
    ),
    'utf8',
  )
  const ledger = new ResearcherLedger(process.env.RESEARCHER_LEDGER_URI ?? '')
  try {
    const billing = new ResearcherBilling(ledger, pricing)
    const search = tavilySearch(process.env.TAVILY_API_KEY ?? '', billing)
    const model = researcherModel(
      process.env.OPENAI_API_KEY ?? '',
      pricing.rates.model,
      instructions,
      billing,
      fetch,
      news ? researcherNewsJSONSchema() : undefined,
    )
    const browser = await launchSourceBrowser()
    try {
      return await runLiveResearcher(
        client,
        job,
        {
          sources: async () => {
            const result = z
              .object({ docs: z.array(z.unknown()), hasNextPage: z.literal(false) })
              .parse(await client.request('/api/sources?limit=1000&depth=0'))
            return result.docs
          },
          target: async (id) =>
            z
              .record(z.string(), z.unknown())
              .parse(
                await client.request(`/api/rescue-centers/${id}?locale=en&depth=0&draft=true`),
              ),
          search,
          model,
          fetch: (source) =>
            fetchSourceSnapshot(source, (html) => extractSourceText(browser, html)),
        },
        billing,
      )
    } finally {
      await browser.close()
    }
  } finally {
    await ledger.close()
  }
}

try {
  process.stdout.write(`${JSON.stringify(await run())}\n`)
} catch (error) {
  // A second cron invocation is an ordinary no-op. No provider body or credentials in logs.
  if (error instanceof AgentError && error.code === 'researcher_duplicate_job') {
    process.stdout.write('{"outcome":"duplicate"}\n')
  } else {
    process.stderr.write(
      `Researcher failed (${error instanceof AgentError ? error.code : 'configuration_or_runtime'}). Check agent-runs and the budget ledger.\n`,
    )
    process.exitCode = 1
  }
}

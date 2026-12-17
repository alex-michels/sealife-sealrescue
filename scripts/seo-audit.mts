import 'dotenv/config'
import { AgentCMSClient } from '../src/agents/cmsClient'
import { runSeoAudit, UnconfirmedSeoRun } from '../src/agents/seoAudit'

try {
  const key = process.env.SEO_AGENT_API_KEY
  if (
    !key ||
    key === process.env.RESEARCHER_API_KEY ||
    key === process.env.EDITORIAL_AGENT_API_KEY
  ) {
    throw new Error('seo_key_required')
  }
  const result = await runSeoAudit(new AgentCMSClient(process.env.AGENT_CMS_URL ?? '', key))
  process.stdout.write(JSON.stringify(result) + '\n')
  if (!result.complete) process.exitCode = 1
} catch (error) {
  process.stderr.write(
    error instanceof UnconfirmedSeoRun
      ? JSON.stringify({ code: error.code, runId: error.runId }) + '\n'
      : 'SEO audit failed. Check the worker configuration and agent runs.\n',
  )
  process.exitCode = 1
}

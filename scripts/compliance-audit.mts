import 'dotenv/config'
import { AgentCMSClient } from '../src/agents/cmsClient'
import { collectCompliance, recordCompliance, summary } from '../src/agents/complianceAudit'

async function run() {
  const args = process.argv.slice(2)
  if (args.length === 0) return summary(await collectCompliance())
  if (args.length !== 1 || args[0] !== '--record') throw new Error('arguments')
  const { SERVER_URL, COMPLIANCE_AGENT_API_KEY, COMPLIANCE_AGENT_USER_ID } = process.env
  if (!SERVER_URL || !COMPLIANCE_AGENT_API_KEY || !COMPLIANCE_AGENT_USER_ID)
    throw new Error('configuration')
  return recordCompliance(
    new AgentCMSClient(SERVER_URL, COMPLIANCE_AGENT_API_KEY),
    COMPLIANCE_AGENT_USER_ID,
  )
}

try {
  const report = await run()
  console.log(JSON.stringify(report, null, 2))
  if (report.coverage !== 'complete') process.exitCode = 2
} catch {
  console.error(
    'Compliance audit failed. Check configuration and existing reports before retrying.',
  )
  process.exitCode = 1
}

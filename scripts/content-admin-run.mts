import 'dotenv/config'
import { z } from 'zod'
import { AgentCMSClient } from '../src/agents/cmsClient'
import { runContentAdmin } from '../src/agents/contentAdmin'
import {
  extractSourceText,
  fetchSourceSnapshot,
  launchSourceBrowser,
} from '../src/agents/sourceFetcher'

try {
  const [parentId] = z
    .tuple([
      z
        .string()
        .regex(/^[1-9]\d*$/)
        .transform(Number)
        .pipe(z.int().positive()),
    ])
    .parse(process.argv.slice(2))
  const client = new AgentCMSClient(
    process.env.AGENT_CMS_URL ?? '',
    process.env.CONTENT_ADMIN_API_KEY ?? '',
  )
  const result = await runContentAdmin(client, parentId, async (source) => {
    const browser = await launchSourceBrowser()
    try {
      return await fetchSourceSnapshot(source, (html) => extractSourceText(browser, html))
    } finally {
      await browser.close()
    }
  })
  process.stdout.write(JSON.stringify(result) + '\n')
} catch {
  process.stderr.write(
    'Content Admin failed. Check the proposal ID, agent-runs and review queue.\n',
  )
  process.exitCode = 1
}

import { AgentCMSClient } from '../src/agents/cmsClient.js'
import {
  extractSourceText,
  fetchSourceSnapshot,
  launchSourceBrowser,
} from '../src/agents/sourceFetcher.js'
import { runTranslator } from '../src/agents/translator.js'
import { translationModel } from '../src/agents/translationModel.js'

let browser: Awaited<ReturnType<typeof launchSourceBrowser>> | undefined
try {
  const { AGENT_CMS_URL, TRANSLATOR_API_KEY, TRANSLATOR_MODEL } = process.env
  if (
    !AGENT_CMS_URL ||
    !TRANSLATOR_API_KEY ||
    !TRANSLATOR_MODEL ||
    process.argv.length !== 3 ||
    !/^[1-9]\d*$/.test(process.argv[2])
  ) {
    throw new Error('invalid_configuration')
  }
  const client = new AgentCMSClient(AGENT_CMS_URL, TRANSLATOR_API_KEY)
  const result = await runTranslator(client, Number(process.argv[2]), {
    translate: translationModel(TRANSLATOR_MODEL),
    fetchSource: async (source) => {
      const instance = (browser ??= await launchSourceBrowser())
      return fetchSourceSnapshot(source, (html) => extractSourceText(instance, html))
    },
  })
  console.log(JSON.stringify(result))
} catch {
  console.error(
    'Translation failed. Check configuration and reconcile the agent run before retrying.',
  )
  process.exitCode = 1
} finally {
  await browser?.close()
}

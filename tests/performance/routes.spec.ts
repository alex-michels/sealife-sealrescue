import { test } from '@playwright/test'
import { launch, type Browser as Chrome } from 'puppeteer-core'
import { auditRoute } from './measure'

let chrome: Chrome | undefined
test.beforeAll(async () => {
  chrome = await launch({ channel: 'chrome', headless: true, pipe: true })
})
test.afterAll(async () => {
  await chrome?.close()
})

for (const site of ['sealife', 'sealrescue'] as const) {
  for (const lang of ['en', 'ru'] as const) {
    test(`QA-03 ${site} ${lang} home`, async ({ browser }) => {
      if (!chrome) throw new Error('Lighthouse browser is missing')
      await auditRoute(browser, chrome, { site, lang })
    })
  }
}

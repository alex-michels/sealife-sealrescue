import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, type Browser } from '@playwright/test'
import type { Browser as Chrome } from 'puppeteer-core'
import lighthouse, { desktopConfig } from 'lighthouse'

type Target = {
  site: 'sealife' | 'sealrescue'
  lang: 'ru' | 'en'
}

export async function auditRoute(browser: Browser, chrome: Chrome, target: Target) {
  const url = 'http://localhost:3000/' + target.lang + '?site=' + target.site
  const label = [target.site, target.lang, 'home'].join('-')
  const dir = join('performance-reports', label)
  await mkdir(dir, { recursive: true })
  const check = await browser.newPage()
  try {
    expect((await check.goto(url))?.status()).toBe(200)
    expect(check.url()).toBe(url)
    await expect(check.locator('html')).toHaveAttribute('data-site', target.site)
    await expect(check.locator('html')).toHaveAttribute('lang', target.lang)
    await expect(check.getByRole('heading', { level: 1 })).toBeVisible()
  } finally {
    await check.close()
  }
  const page = await chrome.newPage()
  const result = await lighthouse(
    url,
    {
      output: 'html',
      logLevel: 'error',
      onlyCategories: ['performance', 'accessibility', 'seo'],
    },
    desktopConfig,
    page,
  ).finally(() => page.close())
  if (!result || typeof result.report !== 'string')
    throw new Error('No Lighthouse report for ' + label)
  await writeFile(join(dir, 'run-1.html'), result.report)
  const { lhr } = result
  if (lhr.runtimeError) throw new Error(label + ': ' + lhr.runtimeError.message)
  expect(lhr.finalDisplayedUrl).toBe(url)
  expect(lhr.audits['http-status-code']?.score).toBe(1)
  for (const name of ['performance', 'accessibility', 'seo']) {
    expect(lhr.categories[name]?.score).toBeGreaterThanOrEqual(0)
    expect(lhr.categories[name]?.score).toBeLessThanOrEqual(1)
  }
}

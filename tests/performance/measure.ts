import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, type Browser } from '@playwright/test'
import type { Browser as Chrome } from 'puppeteer-core'
import { observeAssets } from './assets'
import lighthouse, { desktopConfig } from 'lighthouse'
import { assess, budgets, sample, type Sample } from './budgets'
import { workflowIdentity } from '../../src/agents/monitorReports'

type Target = {
  site: 'sealife' | 'sealrescue'
  lang: 'ru' | 'en'
  path: string
  title?: string
}

type MetricsWindow = Window & {
  webVitals?: typeof import('web-vitals')
  inpMs?: number
}

// This observer exists only in Playwright. No analytics, consent override or production script.
async function interaction(browser: Browser, url: string, target: Target) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const checkAssets = observeAssets(page)
  try {
    const response = await page.goto(url)
    expect(response?.status()).toBe(200)
    expect(page.url()).toBe(url)
    await expect(page.locator('html')).toHaveAttribute('data-site', target.site)
    await expect(page.locator('html')).toHaveAttribute('lang', target.lang)
    const heading = page.getByRole('heading', { level: 1 })
    await expect(heading).toBeVisible()
    if (target.title) await expect(heading).toContainText(target.title)
    await page.addScriptTag({ path: 'node_modules/web-vitals/dist/web-vitals.iife.js' })
    await page.evaluate(async () => {
      await document.fonts.ready
      const w = window as MetricsWindow
      if (!w.webVitals) throw new Error('Web Vitals observer was not loaded')
      w.webVitals.onINP(
        (m) => {
          w.inpMs = m.value
        },
        { reportAllChanges: true, durationThreshold: 16 },
      )
    })
    const trigger = page.locator('header button[aria-haspopup="menu"]')
    await trigger.click()
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await trigger.press('Escape')
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await expect(trigger).toBeFocused()
    await page.waitForFunction(() => Number.isFinite((window as MetricsWindow).inpMs), undefined, {
      timeout: 5000,
    })
    // Wait for the last Event Timing entries, including the keyboard interaction.
    const inp = await page.evaluate(async () => {
      await new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      )
      await new Promise<void>((done) => requestIdleCallback(() => done(), { timeout: 1000 }))
      return (window as MetricsWindow).inpMs ?? NaN
    })
    await checkAssets(target.lang)
    return inp
  } finally {
    await page.close()
  }
}

export async function auditRoute(browser: Browser, chrome: Chrome, target: Target) {
  const url = 'http://localhost:3000' + target.path + '?site=' + target.site
  const label = [target.site, target.lang, target.title ? 'detail' : 'home'].join('-')
  const dir = join('performance-reports', label)
  await mkdir(dir, { recursive: true })
  const samples: Sample[] = []
  for (let run = 1; run <= 3; run++) {
    const inp = await interaction(browser, url, target)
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
    await writeFile(join(dir, `run-${run}.html`), result.report)
    const { lhr } = result
    if (lhr.runtimeError) throw new Error(label + ': ' + lhr.runtimeError.message)
    expect(lhr.finalDisplayedUrl).toBe(url)
    expect(lhr.audits['http-status-code']?.score).toBe(1)
    expect(lhr.categories.seo?.score).toBeGreaterThanOrEqual(0)
    expect(lhr.categories.seo?.score).toBeLessThanOrEqual(1)
    samples.push(sample(lhr, inp))
  }
  const { median, failures } = assess(samples)
  const report = {
    label,
    url,
    source: workflowIdentity(process.env),
    budgets,
    samples,
    median,
    failures,
  }
  await writeFile(join(dir, 'results.json'), JSON.stringify(report, null, 2) + '\n')
  console.log(label, median)
  expect(failures, label + ' performance budgets').toEqual([])
}

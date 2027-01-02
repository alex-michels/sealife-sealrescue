import { randomUUID } from 'node:crypto'
import { AxeBuilder } from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { getPayload, type Payload } from 'payload'
import config from '../../src/payload.config'

// QA-26. Give each list a real published entry, even against CI's initially empty database.
const slug = `qa26-${randomUUID()}`
let payload: Payload

test.beforeAll(async () => {
  test.setTimeout(120_000)
  payload = await getPayload({ config })
  await payload.create({
    collection: 'content',
    locale: 'en',
    data: { slug, type: 'article', title: 'Accessibility test article', _status: 'published' },
  })
  await payload.create({
    collection: 'rescue-centers',
    data: {
      slug,
      name: 'Accessibility test center',
      country: 'GB',
      status: 'needs_check',
      _status: 'published',
    },
  })
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  if (!payload) return
  for (const collection of ['content', 'rescue-centers'] as const) {
    await payload.delete({ collection, where: { slug: { equals: slug } } })
  }
})

for (const site of ['sealife', 'sealrescue'] as const) {
  const rescue = site === 'sealrescue'
  const detail = rescue ? `/en/rescue-centers/${slug}` : `/en/${slug}`
  const routes = {
    home: '/en',
    list: rescue ? '/en/rescue-centers' : '/en/articles',
    detail,
    legal: '/de/legal-notice',
    missing: `/en/missing-${slug}`,
    styleguide: '/en/styleguide',
    'styleguide-ru': '/ru/styleguide',
    report: rescue ? '/ru/report' : '/ru/feedback',
  }

  for (const [view, path] of Object.entries(routes)) {
    test(`QA-26 ${site} ${view} has no serious or critical axe violations`, async ({ page }) => {
      const response = await page.goto(`http://localhost:3000${path}?site=${site}`)
      expect(response?.status()).toBe(view === 'missing' ? 404 : 200)
      await expect(page.locator('html')).toHaveAttribute('data-site', site)
      const heading = page.getByRole('heading', { level: 1 })
      await expect(heading).toBeVisible()
      if (view === 'list')
        await expect(page.locator(`main a[href="${detail}"]`).first()).toBeVisible()
      if (view.startsWith('styleguide')) {
        await expect(heading).toHaveText(view === 'styleguide' ? 'Design system' : 'Дизайн-система')
        await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute(
          'content',
          /noindex/,
        )
      }
      if (view === 'report') await expect(page.locator('textarea[name="message"]')).toBeVisible()
      await page.evaluate(() => document.fonts.ready.then(() => undefined))
      const results = await new AxeBuilder({ page }).analyze()
      const failures = results.violations
        .filter(({ impact }) => impact === 'critical' || impact === 'serious')
        .map(({ id, impact, nodes, helpUrl }) => ({
          id,
          impact,
          helpUrl,
          nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
        }))
      expect(failures).toEqual([])
    })
  }
}

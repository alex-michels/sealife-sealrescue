import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { getPayload } from 'payload'
import config from '../../src/payload.config'

test('M4-T04 · select overlapping centers, pan, zoom and reach filtered cards', async ({
  page,
}) => {
  test.setTimeout(150_000)
  const payload = await getPayload({ config })
  const region = 'map-' + randomUUID()
  const directory = (locale: 'ru' | 'en') =>
    `http://localhost:3000/${locale}/rescue-centers?site=sealrescue&region=${region}`
  const fixtures: { name: string; country: string; location?: [number, number] }[] = [
    { name: 'Alpha Marine Team', country: 'GB', location: [-6, 55] },
    { name: 'Beta Mobile Team', country: 'GB', location: [-6, 55] },
    { name: 'Pacific Rescue', country: 'KR', location: [127, 36] },
    { name: 'Radio Desk', country: 'KR' },
  ]
  const ids: number[] = []
  try {
    for (const [i, fixture] of fixtures.entries()) {
      const row = await payload.create({
        collection: 'rescue-centers',
        data: {
          ...fixture,
          region,
          slug: region + '-' + i,
          _status: 'published',
          dispatchOnly: i === 1,
          status: i === 2 ? 'needs_check' : 'unconfirmed',
        },
      })
      ids.push(row.id)
    }
    await page.setViewportSize({ width: 320, height: 740 })
    await page.goto(directory('en'))
    await expect(page.locator('article[id^="center-"]')).toHaveCount(4)
    await page.locator('a[href="#center-map-toggle"]').click()
    const toggle = page.locator('#center-map-toggle')
    await expect(toggle).toBeFocused()
    const outside: string[] = []
    page.on('request', (req) => {
      if (/^https?:/.test(req.url()) && new URL(req.url()).origin !== 'http://localhost:3000')
        outside.push(req.resourceType())
    })
    await toggle.press('Enter')
    const map = page.locator('#center-map')
    const drawing = map.getByRole('group', { name: 'Interactive map' })
    const view = drawing.locator('svg')
    const index = map.locator('#map-index')
    const pair = drawing.getByRole('button', { name: 'Show centers in this group · 2' })
    await expect(pair).toBeVisible()
    await expect(index.getByRole('link')).toHaveCount(3)
    await expect(index).not.toContainText('Radio Desk')
    await pair.press('Enter')
    await expect(index.getByRole('heading')).toBeFocused()
    await expect(index.getByRole('link')).toHaveCount(2)
    await expect(index).toContainText('Coordinates · Unverified')
    await expect(index).toContainText('Do not bring the animal')
    await expect(index).not.toContainText('Pacific Rescue')
    const beta = index.getByRole('button', { name: /Locate on map.*Beta Mobile Team/ })
    await beta.click()
    await expect(beta).toHaveAttribute('aria-pressed', 'true')
    await expect(drawing).toBeFocused()
    if (process.env.NEXT_PUBLIC_PLAUSIBLE_SRC) {
      const consent = page.getByRole('region', { name: 'Analytics consent' })
      await expect(consent).toBeVisible()
      await expect(consent).not.toHaveCSS('position', 'sticky')
    }
    const located = await view.getAttribute('viewBox')
    await drawing.press('Equal')
    await expect(view).not.toHaveAttribute('viewBox', located!)
    await drawing.press('Minus')
    await expect(view).toHaveAttribute('viewBox', located!)
    await drawing.press('ArrowRight')
    await expect(view).not.toHaveAttribute('viewBox', located!)
    await map.getByRole('button', { name: 'West' }).click()
    await expect(view).toHaveAttribute('viewBox', located!)
    await drawing.press('Home')
    await expect(index.getByRole('link')).toHaveCount(3)
    await expect(pair).toBeVisible()
    await index.getByRole('link', { name: 'Beta Mobile Team' }).click()
    await expect(page.locator('#center-' + region + '-1')).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(outside).toEqual([])

    await page.goto(directory('en') + '&status=needs_check')
    await expect(page.locator('article[id^="center-"]')).toHaveCount(1)
    await toggle.click()
    await expect(index.getByRole('link')).toHaveCount(1)
    await expect(index).toContainText('Pacific Rescue')

    await page.setViewportSize({ width: 1100, height: 850 })
    await page.route('**/maps/land.svg', (route) => route.fulfill({ status: 404 }), { times: 1 })
    await page.goto(directory('ru'))
    await toggle.click()
    await expect(map.getByRole('alert')).toContainText('Береговая линия не загрузилась')
    await expect(index.getByRole('link')).toHaveCount(3)
    await map.getByRole('button', { name: 'Обновить' }).click()
    await expect(map.getByRole('button', { name: /Показать центры в группе/ })).toBeVisible()
    await toggle.click()
    await expect(map).toBeHidden()
  } finally {
    for (const id of ids) await payload.delete({ collection: 'rescue-centers', id })
  }
})

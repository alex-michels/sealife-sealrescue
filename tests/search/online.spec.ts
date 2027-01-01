import { test, expect } from '@playwright/test'

const base = 'http://localhost:3000'

test('M4-T06 · submit by keyboard, isolate the search from URL history, recover after an error', async ({
  page,
}) => {
  await page.goto(base + '/ru/search?site=sealrescue')
  await expect(page.locator('main a[href="/ru/what-to-do"]')).toBeVisible()
  await expect(page.locator('main a[href="/ru/rescue-centers"]')).toBeVisible()
  const input = page.getByRole('searchbox')
  await input.fill('Центры')
  await input.press('Enter')
  await expect(page.getByRole('heading', { name: /Результаты поиска/ })).toBeFocused()
  await expect(page.locator('main li a[href="/ru/rescue-centers"]')).toBeVisible()
  expect(page.url()).toBe(base + '/ru/search?site=sealrescue')
  await page.route('**/api/site-search', (route) => route.fulfill({ status: 503, json: {} }))
  await input.fill('Поиск')
  await input.press('Enter')
  await expect(page.locator('main').getByRole('status')).toContainText('Поиск сейчас недоступен')
  await page.unroute('**/api/site-search')
  await input.fill('Центры')
  await input.press('Enter')
  await expect(page.getByRole('heading', { name: /Результаты поиска/ })).toBeFocused()
  await expect(page.locator('main li a[href="/ru/rescue-centers"]')).toBeVisible()
})

test('M4-T06 · find pages on the English site and expose no backend details', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 })
  const queries: string[] = []
  page.on('request', (req) => {
    if (req.url().includes('/api/site-search')) queries.push(req.method() + ' ' + req.url())
  })
  await page.goto(base + '/en?site=sealife')
  await page.getByRole('link', { name: 'Search this site' }).click()
  await page.getByRole('searchbox').fill('Quizzes')
  await page.getByRole('searchbox').press('Enter')
  await expect(page.locator('main li a[href="/en/quizzes"]')).toBeVisible()
  expect(queries).toEqual(['POST ' + base + '/api/site-search'])
  expect(await page.locator('html').evaluate((el) => el.scrollWidth)).toBe(320)
  expect(await page.content()).not.toContain('sl_public_v1_')
  await page.getByRole('searchbox').fill('unfindablestringfixture')
  await page.getByRole('searchbox').press('Enter')
  await expect(page.getByRole('heading', { name: /Search results/ })).toBeFocused()
  await expect(page.getByText('No results. Try a different word.')).toBeVisible()
})

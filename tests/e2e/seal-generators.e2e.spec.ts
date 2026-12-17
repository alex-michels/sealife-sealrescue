import { expect, test } from '@playwright/test'

const base = 'http://localhost:3000'

test.describe('M1-T23 · Seal Bureau', () => {
  test.use({ viewport: { width: 320, height: 720 } })

  for (const locale of ['en', 'ru'] as const) {
    test(`${locale} · all three generators work with the keyboard and keep the phrase local`, async ({
      page,
    }) => {
      const calls: unknown[] = []
      const marker = 'PrivatePhrase123'
      const leaked: string[] = []
      page.on('request', (request) => {
        if (request.url().includes(marker) || request.postData()?.includes(marker))
          leaked.push(request.method())
      })
      // Exercise only test doubles. Never write to the real clipboard or share sheet.
      await page.exposeFunction('captureResult', (data: unknown) => {
        calls.push(data)
      })
      await page.addInitScript(() => {
        const capture = (data: unknown) =>
          (
            window as typeof window & { captureResult: (data: unknown) => Promise<void> }
          ).captureResult(data)
        Object.defineProperty(navigator, 'share', { value: (data: ShareData) => capture(data) })
        Object.defineProperty(navigator, 'clipboard', {
          value: { writeText: (text: string) => capture(text) },
        })
      })
      const url = `${base}/${locale}/generators`
      await page.goto(url)
      const main = page.getByRole('main')
      await expect(main.getByRole('heading', { level: 1 })).toHaveText(
        locale === 'ru' ? 'Тюль-бюро' : 'Seal Bureau',
      )
      const selects = main.getByRole('combobox')
      await expect(selects).toHaveCount(2)
      await expect(selects.first()).toBeEnabled()
      await expect(main.getByText(/Turn on JavaScript|Включи JavaScript/)).toHaveCount(0)
      for (const [index, selector] of ['seal', 'stars'].entries()) {
        const result = main.locator(`section[aria-labelledby="${selector}"] p[aria-live]`)
        const select = selects.nth(index)
        await expect(select).toBeEnabled()
        const initial = await result.innerText()
        await select.focus()
        await select.press('ArrowDown')
        await expect(result).not.toHaveText(initial)
      }
      const translator = main.locator('section[aria-labelledby="translator"]')
      const input = translator.getByRole('textbox')
      const translate = translator.getByRole('button', {
        name: locale === 'ru' ? 'Перевести' : 'Translate',
      })
      await expect(translate).toBeDisabled()
      const hello = locale === 'ru' ? 'Привет' : 'Hello'
      const translated = locale === 'ru' ? 'Тюленьк' : 'Ahoy'
      const rest = `${marker} <b>${'X'.repeat(80)}</b>`
      await input.fill(`${hello}, ${rest}`)
      await input.press('Tab')
      await expect(translate).toBeFocused()
      await translate.press('Enter')
      const output = translator.locator('p[aria-live]')
      const expected = `${translated}, ${rest}`
      await expect(output).toHaveText(expected)
      await expect(output.locator('b')).toHaveCount(0)
      expect(calls).toEqual([])
      const copy = translator.getByRole('button', { name: locale === 'ru' ? 'Копировать' : 'Copy' })
      const share = translator.getByRole('button', {
        name: locale === 'ru' ? 'Поделиться' : 'Share',
      })
      await copy.press('Enter')
      await expect.poll(() => calls).toEqual([expected])
      await share.press('Enter')
      await expect.poll(() => calls).toEqual([expected, { text: expected }])
      await expect(main).toHaveJSProperty('scrollWidth', 320)
      await input.fill(' ')
      await expect(translate).toBeDisabled()
      await expect(share).toHaveCount(0)
      await expect(page).toHaveURL(url)
      expect(leaked).toEqual([])
      expect(
        await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, document.cookie])),
      ).not.toContain(marker)
    })
  }

  test('has localized links from both lists and appears only on the SeaLife sitemap', async ({
    request,
    page,
  }) => {
    const site = await request.get(base + '/sitemap.xml')
    const rescue = await request.get(base + '/sitemap.xml?site=sealrescue')
    expect(site.ok()).toBe(true)
    expect(rescue.ok()).toBe(true)
    const xml = await site.text()
    expect(xml).not.toContain('/de/generators')
    expect(await rescue.text()).not.toContain('/generators')
    for (const [locale, section] of [
      ['ru', 'games'],
      ['en', 'quizzes'],
    ]) {
      const path = '/' + locale + '/generators'
      expect(xml).toContain(path + '</loc>')
      await page.goto(base + '/' + locale + '/' + section)
      const link = page.getByRole('main').getByRole('link', { name: /Тюль-бюро|Seal Bureau/ })
      await expect(link).toHaveAttribute('href', path)
      await link.click()
      await expect(page).toHaveURL(base + path)
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        'https://sealife.info' + path,
      )
    }
  })

  test('works as a read-only page without JavaScript', async ({ browser }) => {
    const page = await browser.newPage({ javaScriptEnabled: false })
    try {
      for (const [locale, tip] of [
        ['en', 'Turn on JavaScript'],
        ['ru', 'Включи JavaScript'],
      ]) {
        await page.goto(base + '/' + locale + '/generators')
        const main = page.getByRole('main')
        await expect(main.getByRole('textbox')).toBeDisabled()
        await expect(main.locator('form')).toHaveCount(0)
        await expect(main.getByText(tip, { exact: false })).toBeVisible()
        for (const card of ['seal', 'stars']) {
          const reading = main.locator('section[aria-labelledby="' + card + '"] p[aria-live]')
          await expect(reading).toBeVisible()
          await expect(reading).toContainText('·')
        }
      }
    } finally {
      await page.close()
    }
  })

  test('rejects German content, invented details and rescue-site routes', async ({ request }) => {
    for (const path of [
      '/de/generators',
      '/en/generators/missing',
      '/ru/generators?site=sealrescue',
    ]) {
      expect((await request.get(base + path)).status(), path).toBe(404)
    }
  })
})

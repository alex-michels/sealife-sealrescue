import { randomUUID } from 'node:crypto'
import { test, expect, type Page } from '@playwright/test'
import { getPayload } from 'payload'
import config from '../../src/payload.config'

/**
 * QA-25 (e2e): форма «сообщить» (/report, sealrescue) — контракты, существующие УЖЕ:
 *  - email НЕ собирается нигде на форме (инвариант №4 / COMPLIANCE) + явная плашка об этом;
 *  - за гарантированным ответом — ссылка на контакт оператора в legal-notice текущей локали
 *    (на legal-only /de это немецкий Impressum), это contact point оператора, не сбор данных;
 *  - error-состояние: без обязательного сообщения форма не уходит;
 *  - success-состояние после отправки (role=status).
 *
 * Форма — контентный роут, поэтому живёт только на ru/en: /de/report отдаёт 404
 * (проверяется в legal.e2e.spec.ts), немецкоязычный посетитель приходит на /en/report.
 *
 * Проверяем реальную запись в БД. В prod-сборке подменены только скрипт Cloudflare
 * и ответ Siteverify в процессе Playwright, dev без ключей работает локально.
 */

const BASE = 'http://localhost:3000'
const REPORT = `${BASE}/en/report?site=sealrescue`
const API = `${BASE}/api/user-submissions/submit`

async function verify(page: Page, life = false) {
  const button = page.getByRole('button', { name: /Cloudflare Turnstile/ })
  if (process.env.CI || process.env.PLAYWRIGHT_STANDALONE_DIR) await expect(button).toBeVisible()
  if (await button.isVisible()) {
    await page.route('https://challenges.cloudflare.com/**', (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: `window.turnstile = {
          render(node, options) {
            if (options.action === 'rescue_report' && options.sitekey === 'playwright-site') {
              options.callback('${life ? 'playwright-life' : 'playwright-response'}')
            } else options['error-callback']()
            return 'test-widget'
          },
          remove() {}
        }`,
      }),
    )
    await button.click()
  }
}

test.describe('Report form', () => {
  test('email не собирается: ни одного email-поля, есть явная плашка и контакт оператора', async ({
    page,
  }) => {
    await page.goto(REPORT)
    const form = page.locator('form')
    await expect(form).toBeVisible()

    // Инвариант №4: никаких email-инпутов (type/name/autocomplete).
    await expect(page.locator('input[type="email"]')).toHaveCount(0)
    await expect(page.locator('[name*="email" i], [autocomplete*="email" i]')).toHaveCount(0)

    // Явная плашка «мы не собираем email» + ник строго необязательный.
    await expect(
      page.getByText('We collect no email — anywhere, not even to reply', { exact: false }),
    ).toBeVisible()
    await expect(page.getByLabel(/TG\/VK handle \(optional\)|Ник в TG\/VK/)).toBeVisible()

    // Ответ гарантируется через контакт оператора в legal notice (не через сбор данных).
    await expect(page.getByRole('link', { name: 'in the legal notice' })).toHaveAttribute(
      'href',
      '/en/legal-notice',
    )
  })

  test('error-состояние: пустое обязательное сообщение блокирует отправку', async ({ page }) => {
    await page.goto(REPORT)
    await verify(page)
    await page.getByRole('button', { name: 'Send for moderation' }).click()
    // Браузерная валидация required: форма не отправлена, success-статуса нет.
    await expect(page.getByRole('status')).toHaveCount(0)
    const invalid = await page
      .locator('textarea[name="message"]')
      .evaluate((el) => (el as HTMLTextAreaElement).validity.valueMissing)
    expect(invalid).toBe(true)
  })

  test('предложение центра записывается один раз и только на премодерацию', async ({ page }) => {
    test.setTimeout(120_000)
    const payload = await getPayload({ config })
    const message = `QA-25 ${randomUUID()}`
    try {
      await page.goto(REPORT)
      await page
        .getByRole('combobox', { name: 'What would you like to do?' })
        .selectOption('new_center')
      await page.locator('textarea[name="message"]').fill(message)
      await verify(page)
      await page.getByRole('button', { name: 'Send for moderation' }).click()
      await expect(page.getByRole('status')).toContainText('pre-moderation', { timeout: 20_000 })
      const { docs } = await payload.find({
        collection: 'user-submissions',
        where: { content: { equals: message } },
      })
      expect(docs).toHaveLength(1)
      expect(docs[0]).toMatchObject({
        submissionType: 'new_center',
        status: 'pending',
        contactHandle: null,
      })
    } finally {
      const removed = await payload.delete({
        collection: 'user-submissions',
        where: { content: { equals: message } },
      })
      if (removed.docs.length) {
        await payload.delete({
          collection: 'moderation-events',
          where: { submissionId: { in: removed.docs.map(({ id }) => id) } },
        })
      }
    }
  })

  test('ограничение частоты и ошибка сервера не стирают ввод и не показывают успех', async ({
    page,
  }) => {
    await page.goto(REPORT)
    const field = page.locator('textarea[name="message"]')
    await field.fill('QA-25 message')
    for (const [status, error] of [
      [429, 'Too many attempts'],
      [503, 'could not be confirmed'],
    ] as const) {
      await page.route(API, (route) => route.fulfill({ status }), { times: 1 })
      await verify(page)
      await page.getByRole('button', { name: 'Send for moderation' }).click()
      await expect(page.locator('form').getByRole('alert')).toContainText(error)
      await expect(field).toHaveValue('QA-25 message')
      await expect(page.getByRole('status')).toHaveCount(0)
    }
  })

  test('указанный в сообщении или нике email блокируется до отправки', async ({ page }) => {
    await page.goto(`${BASE}/ru/report?site=sealrescue&center=test-center`)
    await expect(page.getByRole('link', { name: 'test-center' })).toHaveAttribute(
      'href',
      '/ru/rescue-centers/test-center',
    )
    const message = page.locator('textarea[name="message"]')
    const submit = page.getByRole('button', { name: 'Отправить на модерацию' })
    await message.fill('contact@example.org')
    await verify(page)
    await submit.click()
    await expect(page.locator('form').getByRole('alert')).toContainText('без адресов')
    await message.fill('Нет номера телефона')
    await page.locator('input[name="nick"]').fill('contact@example.org')
    await submit.click()
    await expect(page.locator('form').getByRole('alert')).toContainText('Введите ник')
  })

  test('прямой REST create закрыт для анонимов', async ({ request }) => {
    const response = await request.post(`${BASE}/api/user-submissions`, {
      data: { submissionType: 'report', content: 'QA-25', status: 'approved' },
    })
    expect(response.status()).toBe(403)
  })
})

for (const site of ['sealife', 'sealrescue']) {
  const life = site === 'sealife'
  test('EU-10 · links reach a private review form for ' + site, async ({ page }) => {
    test.setTimeout(120_000)
    const payload = await getPayload({ config })
    const message = 'EU-10 ' + randomUUID()
    const location = 'https://sealife.info/en/article'
    try {
      for (const locale of ['ru', 'de', 'en']) {
        const lang = locale === 'de' ? 'en' : locale
        const path = '/' + lang + (life ? '/feedback' : '/report?review=1')
        const response = await page.goto(BASE + '/' + locale + '/legal-notice?site=' + site)
        expect(response?.status()).toBe(200)
        const link = page.locator('main a[href="' + path + '"]')
        await expect(link).toBeVisible()
        if (locale === 'en') await link.click()
      }
      const form = page.locator('main form')
      const choice = form.getByRole('combobox')
      await expect(choice).toHaveValue('report')
      await expect(form.locator('input[type=email], input[name=nick]')).toHaveCount(0)
      await form.locator('input[name=location]').fill('https://sealife.info/en?tracking=test')
      await form.locator('textarea').fill(message)
      await form.getByRole('checkbox').check()
      await verify(page, life)
      const submit = form.getByRole('button', { name: 'Send for moderation' })
      await submit.click()
      await expect(form.getByRole('alert')).toContainText('public page address')
      await form.locator('input[name=location]').fill(location)
      await choice.selectOption('appeal')
      await expect(form.getByRole('checkbox')).not.toBeChecked()
      await form.getByRole('checkbox').check()
      await submit.click()
      await expect(form.getByRole('status')).toContainText('pre-moderation')
      const where = { content: { equals: message } }
      const result = await payload.find({ collection: 'user-submissions', where })
      expect(result.docs).toMatchObject([
        {
          status: 'pending',
          relatedId: location,
          relatedCollection: 'site-appeal',
          contactHandle: null,
        },
      ])
      await expect(
        payload.find({ collection: 'user-submissions', where, overrideAccess: false }),
      ).rejects.toMatchObject({ name: 'Forbidden' })
    } finally {
      const removed = await payload.delete({
        collection: 'user-submissions',
        where: { content: { equals: message } },
      })
      if (removed.docs.length)
        await payload.delete({
          collection: 'moderation-events',
          where: { submissionId: { in: removed.docs.map((d) => d.id) } },
        })
    }
  })
}

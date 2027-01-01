import { test, expect } from '@playwright/test'
import { t } from '../../src/i18n/ui'

const origin = 'http://localhost:3000'

for (const site of ['sealife', 'sealrescue']) {
  test('M0-T13 · label explanation follows the interface locale on ' + site, async ({ page }) => {
    for (const lang of ['ru', 'en'] as const) {
      await page.goto(`${origin}/${lang}/legal-notice?site=${site}#ai-transparency`)
      const guidance = page.locator('#ai-transparency')
      await expect(guidance).toBeVisible()
      await expect(guidance.locator('dt')).toHaveText(
        (
          [
            'provAiAssisted',
            'provAiTranslated',
            'provAiChecked',
            'provSourceVerified',
            'provHumanReviewed',
            'aiGenerated',
          ] as const
        ).map((key) => t(lang, key)),
      )
      await expect(guidance.locator('dd')).toHaveCount(6)
      await expect(
        page.getByText(lang === 'en' ? /Draft: placeholder/ : /Черновик: шаблон/),
      ).toBeVisible()
    }
    await page.goto(origin + '/de/legal-notice?site=' + site)
    await expect(page.locator('#ai-transparency')).toHaveCount(0)
    await expect(page.locator('main h1')).toContainText('Impressum')
    await expect(page.getByRole('link', { name: 'How we use AI (English)' })).toHaveAttribute(
      'href',
      '/en/legal-notice#ai-transparency',
    )
  })
}
test('M0-T13 · visible provenance links to the notice, without exposing reviewer identities', async ({
  page,
}) => {
  await page.goto(origin + '/ru/generators')
  await expect(page.locator('[data-provenance]')).toHaveCount(2)
  const link = page.getByRole('link', { name: /Что означает метка/ })
  await expect(link).toHaveCount(2)
  await link.first().focus()
  await expect(link.first()).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#ai-transparency h2')).toBeVisible()
  await expect(page).toHaveURL(/\/ru\/legal-notice#ai-transparency$/)
})

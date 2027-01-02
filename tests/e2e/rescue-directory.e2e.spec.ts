import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { getPayload } from 'payload'
import config from '../../src/payload.config'

const base = 'http://localhost:3000'
test('M2-T02 · only published centers in both locales, safe details and local map', async ({
  page,
  request,
}) => {
  test.setTimeout(150000)
  const payload = await getPayload({ config })
  const slug = 'directory-' + randomUUID()
  const now = new Date().toISOString()
  const source = await payload.create({
    collection: 'sources',
    data: {
      type: 'official',
      url: 'https://directory.example/hidden-path?key=private-token',
      lastFetchedAt: now,
      trustLevel: 1,
      notes: 'staff-only-note',
    },
  })
  const ids: number[] = []
  try {
    const center = await payload.create({
      collection: 'rescue-centers',
      locale: 'en',
      data: {
        slug,
        name: slug,
        country: 'GB',
        region: slug,
        address: 'Address ' + slug,
        _status: 'published',
        status: 'active',
        verifiedByHumanAt: now,
        verificationScore: 0.95,
        sources: [source.id],
        operatingLanguages: ['en', 'de'],
        location: [-6, 55],
        socialLinks: [{ platform: 'other', url: 'https://social.example/center' }],
        provenance: { aiAssisted: true },
        description: {
          root: {
            type: 'root',
            version: 1,
            direction: 'ltr',
            format: '',
            indent: 0,
            children: [
              {
                type: 'paragraph',
                version: 1,
                children: [{ type: 'text', version: 1, text: 'English only blurb' }],
              },
            ],
          },
        },
      },
    })
    ids.push(center.id)
    const mobile = await payload.create({
      collection: 'rescue-centers',
      locale: 'en',
      data: {
        slug: slug + '-mobile',
        name: slug + '-mobile',
        country: 'GB',
        region: slug,
        address: 'Office ' + slug,
        emergencyPhone: '+1 555 0101',
        dispatchOnly: true,
        serviceArea: 'Test coast',
        fieldChecks: [
          {
            field: 'serviceArea',
            scope: 'en',
            source: source.id,
            checkedAt: now,
            confidence: 0.95,
          },
        ],
        operatingHours: 'Test hours',
        operatorType: 'ngo',
        website: 'https://broken.example/center',
        websiteStatus: 'broken',
        _status: 'published',
        status: 'active',
        verifiedByHumanAt: now,
        verificationScore: 0.95,
        sources: [source.id],
      },
    })
    ids.push(mobile.id)
    for (const draft of [true, false]) {
      const key = slug + (draft ? '-draft' : '-phone')
      const row = await payload.create({
        collection: 'rescue-centers',
        draft,
        data: {
          name: key,
          slug: key,
          country: 'GB',
          region: slug,
          phone: '+1 555 0100',
          _status: draft ? 'draft' : 'published',
          status: 'active',
          verifiedByHumanAt: '2020-01-01T00:00:00.000Z',
          verificationScore: 0.98,
        },
      })
      ids.push(row.id)
    }
    const traffic: string[] = []
    page.on('request', (req) => traffic.push(req.url()))
    await page.goto(`${base}/en/rescue-centers?site=sealrescue&region=${slug}`)
    const card = page.locator('#center-' + slug)
    await expect(card).toContainText('Reviewed by human')
    await expect(card.locator('a[href^="tel:"]')).toHaveCount(0)
    await expect(card.locator('a[href="https://social.example/center"]')).toBeVisible()
    await expect(card.locator('a[href^="https://www.openstreetmap.org/"]')).toHaveAttribute(
      'href',
      /55%2C-6/,
    )
    await expect(card.getByText('directory.example')).toBeVisible()
    await expect(card.locator('a[href*="/report?center="]')).toHaveAttribute(
      'href',
      '/en/report?center=' + slug,
    )
    await expect(page.getByText(/demo mode/i)).toHaveCount(0)
    await expect(page.getByText(slug + '-draft')).toHaveCount(0)
    const phone = page.locator('#center-' + slug + '-phone')
    await expect(phone).toContainText('Needs check')
    await expect(phone.locator('a[href^="tel:"]')).toHaveAttribute('href', 'tel:+15550100')
    await expect(phone.locator('a[href^="tel:"]')).toHaveAccessibleDescription('Unverified')
    // BIO-15: the center review does not certify individual contact fields.
    const dispatch = page.locator('#center-' + slug + '-mobile')
    await expect(dispatch).toContainText('Reviewed by human')
    const line = dispatch.getByRole('link', { name: /Emergency line\s*\+1 555 0101/ })
    await expect(line).toHaveAttribute('href', 'tel:+15550101')
    await expect(line).toHaveAccessibleDescription('Unverified')
    await expect(dispatch).toContainText('Do not bring the animal')
    await expect(dispatch).toContainText('Test coast · Verified')
    await expect(dispatch).toContainText('Test hours · Unverified')
    await expect(dispatch).toContainText('Non-governmental organization')
    await expect(dispatch).toContainText('Website link is broken')
    await expect(dispatch.locator('a[href^="https://broken.example/"]')).toHaveCount(0)
    await expect(dispatch.locator('a[href^="https://www.openstreetmap.org/"]')).toHaveCount(0)
    expect(traffic.some((u) => u.includes('/maps/land.svg'))).toBe(false)
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/maps/land.svg') && r.ok()),
      page.getByRole('button', { name: 'Show on map' }).click(),
    ])
    await expect(page.locator('#center-map a')).toHaveCount(1)
    const filters = page.getByRole('navigation', { name: 'Verification status' })
    await filters.getByRole('link', { name: /Needs check/ }).click()
    await expect(card).toHaveCount(0)
    await expect(phone).toBeVisible()
    const noEmergency = page.getByRole('checkbox', { name: /Has emergency line\s*0/ })
    await expect(noEmergency).toBeVisible()
    await filters.getByRole('link', { name: /All/ }).click()
    await expect(dispatch).toBeVisible()
    await page.getByRole('checkbox', { name: 'Has phone' }).check()
    await page.getByRole('checkbox', { name: /Has emergency line\s*1/ }).check()
    await page.getByRole('button', { name: 'Apply' }).click()
    await expect(page).toHaveURL(/[?&]emergency=1/)
    await expect(dispatch).toBeVisible()
    await expect(phone).toHaveCount(0)
    await expect(card).toHaveCount(0)
    await filters.getByRole('link', { name: /Needs check.*0/ }).click()
    await expect(page).toHaveURL(/[?&]status=needs_check/)
    await expect(noEmergency).toBeChecked()
    await expect(dispatch).toHaveCount(0)
    const ruMobile = await request.get(`${base}/ru/rescue-centers/${slug}-mobile?site=sealrescue`)
    expect(ruMobile.status()).toBe(200)
    const ruHtml = await ruMobile.text()
    expect(ruHtml).toContain('tel:+15550101')
    expect(ruHtml).toContain('Не привозите животное')
    expect(ruHtml).not.toMatch(/Test coast|Test hours|Зона обслуживания|Часы работы/)
    for (const locale of ['ru', 'en']) {
      const response = await request.get(`${base}/${locale}/rescue-centers/${slug}?site=sealrescue`)
      expect(response.status()).toBe(200)
      const html = await response.text()
      expect(html).toContain(slug)
      expect(html).not.toMatch(/hidden-path|private-token|staff-only-note/)
      if (locale === 'ru') {
        expect(html).not.toContain('English only blurb')
        expect(html).not.toContain('Черновик готовил AI')
      } else {
        expect(html).toContain('English only blurb')
        expect(html).toContain('Draft written by AI')
      }
    }
    expect(
      (await request.get(`${base}/en/rescue-centers/${slug}-draft?site=sealrescue`)).status(),
    ).toBe(404)
    const xml = await (await request.get(base + '/sitemap.xml?site=sealrescue')).text()
    for (const locale of ['en', 'ru'])
      expect(xml).toContain(`/${locale}/rescue-centers/${slug}</loc>`)
    expect(xml).not.toContain(slug + '-draft')
  } finally {
    for (const id of ids) await payload.delete({ collection: 'rescue-centers', id })
    await payload.delete({ collection: 'sources', id: source.id })
  }
})

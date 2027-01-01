// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { getPayload } from 'payload'
import config from '@/payload.config'
import { expect, it } from 'vitest'
import { readCenters } from '@/rescue/readCenters'

function description(text: string) {
  return {
    root: {
      type: 'root',
      version: 1,
      direction: 'ltr' as const,
      format: '' as const,
      indent: 0,
      children: [{ type: 'paragraph', version: 1, children: [{ type: 'text', version: 1, text }] }],
    },
  }
}

it('EU-11 · displayed evidence follows a specific blurb and never certifies a different language or contact', async () => {
  const payload = await getPayload({ config })
  const slug = 'description-' + randomUUID()
  const date = new Date(Date.now() - 60000).toISOString()
  const staff = await payload.create({
    collection: 'users',
    data: { role: 'editor', email: slug + '@test.local', password: randomUUID() },
  })
  const writer = {
    user: { ...staff, collection: 'users' as const },
    overrideAccess: false,
    depth: 0,
  }
  const source = await payload.create({
    collection: 'sources',
    data: {
      url: 'https://org.example/' + slug,
      type: 'official',
      lastFetchedAt: date,
      trustLevel: 1,
    },
  })
  let id: number | undefined
  try {
    const row = await payload.create({
      ...writer,
      collection: 'rescue-centers',
      locale: 'en',
      data: {
        name: slug,
        slug,
        country: 'GB',
        status: 'active',
        verifiedByHumanAt: date,
        verificationScore: 0.93,
        description: description('Test description'),
        _status: 'published',
        sources: [source.id],
        provenance: { aiAssisted: true, humanReviewed: true, reviewedAt: '2010-02-01T00:00:00Z' },
        fieldChecks: [
          {
            field: 'description',
            scope: 'en',
            source: source.id,
            confidence: 0.97,
            checkedAt: date,
          },
        ],
      },
    })
    id = row.id
    expect(row.provenance?.reviewedBy).toBe(staff.id)
    expect(row.provenance?.reviewedAt).not.toContain('2010')
    const visible = await payload.findByID({
      collection: 'rescue-centers',
      id,
      overrideAccess: false,
      locale: 'en',
      depth: 1,
    })
    expect(visible.provenance?.reviewedBy).toBeUndefined()
    const [en] = await readCenters('en', slug)
    expect(en.provenance).toMatchObject({
      aiAssisted: true,
      humanReviewed: true,
      sourceVerified: true,
    })
    expect(en.provenance).not.toHaveProperty('reviewedBy')
    expect(en.verifiedFields).toEqual(['description'])
    const [untranslated] = await readCenters('ru', slug)
    expect(untranslated.name).toBe(slug)
    expect(untranslated.provenance).toBeUndefined()
    await payload.update({
      ...writer,
      collection: 'rescue-centers',
      id,
      locale: 'ru',
      data: {
        description: description('Текст для проверки'),
        provenance: { aiTranslated: true },
        approveTranslation: true,
        _status: 'published',
      },
    })
    const [ru] = await readCenters('ru', slug)
    expect(ru.provenance).toMatchObject({
      aiTranslated: true,
      humanReviewed: true,
      sourceVerified: false,
    })
    const changed = await payload.update({
      ...writer,
      collection: 'rescue-centers',
      id,
      locale: 'en',
      data: {
        description: description('Replaced'),
        _status: 'published',
        provenance: { humanReviewed: true },
      },
    })
    expect(changed.provenance).toMatchObject({ humanReviewed: false, reviewedAt: null })
    const [after] = await readCenters('en', slug)
    expect(after.provenance).toMatchObject({ humanReviewed: false, sourceVerified: false })
    expect(after.verifiedFields).toEqual([])
    await expect(
      payload.update({
        collection: 'rescue-centers',
        id,
        locale: 'en',
        overrideAccess: false,
        user: { ...writer.user, role: 'agent' },
        data: { provenance: { humanReviewed: true } },
      }),
    ).rejects.toThrow()
  } finally {
    if (id !== undefined) await payload.delete({ collection: 'rescue-centers', id })
    await payload.delete({ collection: 'sources', id: source.id })
    await payload.delete({ collection: 'users', id: staff.id })
    await payload.db.destroy?.()
  }
}, 150_000)

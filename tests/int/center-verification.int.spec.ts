import { randomUUID } from 'node:crypto'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, expect, it } from 'vitest'
import config from '@/payload.config'
import { readCenters } from '@/rescue/readCenters'

let payload: Payload
beforeAll(async () => {
  payload = await getPayload({ config })
}, 120_000)
afterAll(async () => {
  await payload?.db.destroy?.()
}, 120_000)

it('BIO-15 binds human checks to the saved value, locale and source URL', async () => {
  const slug = 'checks-' + randomUUID()
  const date = new Date(Date.now() - 60_000).toISOString()
  const source = await payload.create({
    collection: 'sources',
    data: {
      type: 'official',
      trustLevel: 1,
      lastFetchedAt: date,
      url: 'https://org.example/' + slug,
    },
  })
  const check = { source: source.id, confidence: 1, checkedAt: date }
  const editor = {
    id: 1,
    email: 'editor@test.local',
    collection: 'users' as const,
    role: 'editor' as const,
  }
  let id: number | undefined
  try {
    const center = await payload.create({
      collection: 'rescue-centers',
      user: editor,
      overrideAccess: false,
      locale: 'en',
      depth: 0,
      data: {
        name: slug,
        country: 'GB',
        slug,
        status: 'active',
        _status: 'published',
        website: 'https://org.example/',
        websiteStatus: 'working',
        emergencyPhone: '+1 555 0100',
        serviceArea: 'North',
        verificationScore: 0.9,
        verifiedByHumanAt: date,
        sources: [source.id],
        fieldChecks: [
          { ...check, field: 'emergencyPhone', scope: 'shared' },
          { ...check, field: 'serviceArea', scope: 'en' },
        ],
      },
    })
    id = center.id
    const anonymous = await payload.findByID({
      collection: 'rescue-centers',
      id,
      overrideAccess: false,
    })
    expect(anonymous.fieldChecks ?? []).toEqual([])
    const read = async (locale: 'ru' | 'en') => (await readCenters(locale, slug))[0]
    expect((await read('en')).verifiedFields).toEqual(['emergencyPhone', 'serviceArea'])
    expect((await read('ru')).verifiedFields).toEqual(['emergencyPhone'])
    // Reviewing a translation does not verify its source, or any of the shared contacts.
    await expect(
      payload.update({
        collection: 'rescue-centers',
        id,
        locale: 'ru',
        user: editor,
        overrideAccess: false,
        data: { serviceArea: 'Север', _status: 'published' },
      }),
    ).rejects.toThrow('Review the Russian translation')
    expect((await read('ru')).verifiedFields).toEqual(['emergencyPhone'])
    await payload.update({
      collection: 'rescue-centers',
      id,
      locale: 'ru',
      user: editor,
      overrideAccess: false,
      data: {
        serviceArea: 'Север',
        approveTranslation: true,
        emergencyPhone: '+1 555 0101',
        website: 'https://new.example/',
        fieldChecks: center.fieldChecks?.map((c) => ({ ...c, fingerprint: 'forged' })),
      },
    })
    expect(await read('en')).toMatchObject({
      websiteStatus: 'unknown',
      verifiedFields: ['serviceArea'],
      emergencyHref: 'tel:+15550101',
    })
    expect((await read('ru')).verifiedFields).toEqual([])
    await payload.update({
      collection: 'rescue-centers',
      id,
      locale: 'en',
      user: editor,
      overrideAccess: false,
      data: {
        fieldChecks: center.fieldChecks?.map((c) => ({
          ...c,
          checkedAt: new Date().toISOString(),
        })),
      },
    })
    expect((await read('en')).verifiedFields).toEqual(['emergencyPhone', 'serviceArea'])
    await payload.update({
      collection: 'sources',
      id: source.id,
      data: { url: source.url + '/changed' },
    })
    expect((await read('en')).verifiedFields).toEqual([])
  } finally {
    if (id) await payload.delete({ collection: 'rescue-centers', id })
    await payload.delete({ collection: 'sources', id: source.id })
  }
}, 60_000)

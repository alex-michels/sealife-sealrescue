// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { getPayload, type Payload } from 'payload'
import { expect, it } from 'vitest'
import config from '@/payload.config'
import { rich } from '@/content/rich'
import {
  indexBatches,
  currentResults,
  type SearchScope,
  type IndexDocument,
} from '@/search/catalog'

async function all(payload: Payload, scope: SearchScope) {
  const records: IndexDocument[] = []
  for await (const batch of indexBatches(payload, scope)) records.push(...batch)
  return records
}

it('M4-T06 · index and retrieval use live, published projections without locale fallback', async () => {
  const payload = await getPayload({ config })
  const slug = 'search-' + randomUUID()
  const english = { site: 'sealife', locale: 'en' } as const
  const rescue = { site: 'sealrescue', locale: 'ru' } as const
  const title = 'Search fixture ' + slug
  try {
    const article = await payload.create({
      collection: 'content',
      locale: 'en',
      data: {
        type: 'article',
        slug,
        title,
        _status: 'published',
        body: rich(['Indexed paragraph']),
      },
    })
    await payload.create({
      collection: 'content',
      draft: true,
      locale: 'en',
      data: { type: 'article', slug: slug + '-draft', title: title + '-draft', _status: 'draft' },
    })
    await payload.create({
      collection: 'rescue-centers',
      locale: 'en',
      data: {
        _status: 'published',
        slug,
        country: 'IE',
        name: title + '-center',
        status: 'needs_check',
        address: 'hidden ' + slug,
        emergencyPhone: '+000 1234567',
      },
    })
    const first = await all(payload, english)
    const key = first.find((doc) => doc.title === title)
    expect(key?.body).toContain('Indexed paragraph')
    expect(
      first.some((doc) => doc.title === title + '-center' || doc.title === title + '-draft'),
    ).toBe(false)
    expect(
      (await all(payload, { ...english, locale: 'ru' })).some((doc) => doc.title === title),
    ).toBe(false)
    const center = (await all(payload, rescue)).find((doc) => doc.title === title + '-center')
    expect(center).toBeDefined()
    expect(JSON.stringify(center)).not.toMatch(/hidden|1234567/)
    expect(await currentResults(payload, rescue, [key!.id, center!.id])).toEqual([
      { kind: 'rescue-centers', title: title + '-center', href: '/ru/rescue-centers/' + slug },
    ])
    expect(await currentResults(payload, english, [key!.id, center!.id])).toEqual([
      { kind: 'content', title, href: '/en/' + slug },
    ])
    await payload.update({
      collection: 'content',
      locale: 'en',
      id: article.id,
      data: { _status: 'published', title: title + '-corrected' },
    })
    expect(await currentResults(payload, english, [key!.id])).toEqual([])
    const edited = (await all(payload, english)).find((doc) => doc.title === title + '-corrected')
    expect(edited).toBeDefined()
    await payload.delete({ collection: 'content', id: article.id })
    expect(await currentResults(payload, english, [edited!.id])).toEqual([])
  } finally {
    await payload.delete({
      collection: 'content',
      where: { slug: { in: [slug, slug + '-draft'] } },
    })
    await payload.delete({ collection: 'rescue-centers', where: { slug: { equals: slug } } })
    await payload.db.destroy?.()
  }
}, 120000)

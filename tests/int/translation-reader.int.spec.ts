import { randomUUID } from 'node:crypto'
import { createLocalReq, getPayload, type Payload, type PayloadRequest } from 'payload'
import { afterAll, beforeAll, expect, it } from 'vitest'
import config from '@/payload.config'
import { listTranslations, readTranslation } from '@/admin/translationReader'

let payload: Payload
let req: PayloadRequest
const email = 'compare-' + randomUUID() + '@test.local'
const slug = 'compare-' + randomUUID()

beforeAll(async () => {
  payload = await getPayload({ config })
  const user = await payload.create({
    collection: 'users',
    data: { email, password: randomUUID(), role: 'translator' },
  })
  req = await createLocalReq({ user: { ...user, collection: 'users' } }, payload)
}, 120_000)

afterAll(async () => {
  if (!payload) return
  try {
    await payload.delete({ collection: 'content', where: { slug: { equals: slug } } })
    await payload.delete({ collection: 'rescue-centers', where: { slug: { equals: slug } } })
    await payload.delete({ collection: 'users', where: { email: { equals: email } } })
  } finally {
    await payload.db.destroy?.()
  }
}, 120_000)

it('finds the exact EN draft that the translation used and never exposes a staff account', async () => {
  const base = { collection: 'content', locale: 'en', draft: true } as const
  const { id } = await payload.create({
    ...base,
    data: { type: 'article', slug, title: 'First', _status: 'draft' },
  })
  const missing = await readTranslation(req, 'content', id, 'en')
  expect(missing?.comparison.status).toBe('missing')
  const update = { ...base, id }
  await payload.update({
    ...update,
    locale: 'ru',
    data: { title: 'Первый', provenance: { aiTranslated: true }, _status: 'draft' },
  })
  expect((await readTranslation(req, 'content', id, 'ru'))?.comparison.status).toBe('current')
  for (const title of ['Second', 'Third']) {
    await payload.update({ ...update, data: { title, _status: 'draft' } })
  }
  await payload.update({
    ...update,
    locale: 'ru',
    data: { seo: { metaDescription: 'Обновление метаописания' }, _status: 'draft' },
  })
  const list = await listTranslations(req, 'content', 1, 'stale')
  expect(list.docs).toContainEqual({ id, slug, published: false, status: 'stale' })
  const result = await readTranslation(req, 'content', id, 'en')
  expect(result?.comparison).toMatchObject({ status: 'stale', baseline: 'matched' })
  expect(result?.comparison.rows[0]).toMatchObject({
    field: 'title',
    en: 'Third',
    ru: 'Первый',
    previous: 'First',
    changed: true,
  })
  expect(result?.ruMarks).toContain('Machine translation')
  expect(result?.enMarks).not.toContain('Machine translation')
  expect(JSON.stringify(result)).not.toContain(email)
  const publicView = await payload.find({
    collection: 'content',
    where: { id: { equals: id } },
    overrideAccess: false,
    draft: false,
  })
  expect(publicView.totalDocs).toBe(0)
}, 60_000)

it('distinguishes clearing a localized field from omitting it in a patch', async () => {
  const draft = { collection: 'content', locale: 'en', draft: true } as const
  const { id } = await payload.create({
    ...draft,
    data: {
      type: 'article',
      title: 'Title',
      excerpt: 'Lead',
      slug: slug + '-clear',
      _status: 'draft',
    },
  })
  try {
    const ru = { ...draft, id, locale: 'ru' } as const
    const data = { title: 'Заголовок', excerpt: 'Анонс', _status: 'draft' } as const
    await payload.update({ ...ru, data })
    const status = async () => (await payload.findByID({ ...draft, id })).translationStatus
    expect(await status()).toBe('current')
    await payload.update({ ...ru, data: { excerpt: null, _status: 'draft' } })
    expect(await status()).toBe('review')
    await payload.update({ ...ru, data })
    expect(await status()).toBe('current')
    await payload.update({ ...draft, id, data: { excerpt: null, _status: 'draft' } })
    expect(await status()).toBe('stale')
    const result = await readTranslation(req, 'content', id, 'en')
    expect(result?.comparison.rows[1]).toMatchObject({ en: '', previous: 'Lead', changed: true })
  } finally {
    await payload.delete({ collection: 'content', id })
  }
}, 60_000)

it('projects only localized center text, even when all optional fields are empty', async () => {
  const privateValue = 'staff-only-' + randomUUID()
  const { id } = await payload.create({
    collection: 'rescue-centers',
    draft: true,
    data: {
      name: privateValue,
      slug,
      country: 'Test',
      phone: privateValue,
      address: privateValue,
      _status: 'draft',
    },
  })
  const detail = await readTranslation(req, 'rescue-centers', id, 'ru')
  const rows = detail?.comparison.rows ?? []
  expect(rows).toContainEqual({ field: 'description', en: '', ru: '' })
  for (const row of rows) {
    expect(['description', 'operatingHours', 'serviceArea']).toContain(row.field)
    expect(row).toMatchObject({ en: '', ru: '' })
  }
  expect(detail?.comparison.status).toBe('unknown')
  expect(JSON.stringify(detail)).not.toContain(privateValue)
  expect((await listTranslations(req, 'rescue-centers', 1)).docs).toContainEqual({
    id,
    slug,
    published: false,
    status: undefined,
  })
}, 60_000)

it('checks staff roles before loading any drafts or history', async () => {
  for (const role of ['viewer', 'agent'] as const) {
    const restricted = await createLocalReq({ user: { ...req.user!, role } }, payload)
    await expect(listTranslations(restricted, 'content', 1)).rejects.toThrow('staff_required')
    await expect(readTranslation(restricted, 'content', 1, 'ru')).rejects.toThrow('staff_required')
  }
})

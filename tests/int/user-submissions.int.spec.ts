import { getPayload, type Payload, type PayloadRequest } from 'payload'
import config from '@/payload.config'
import { describe, it, beforeAll, afterAll, expect, vi } from 'vitest'
import { submitReport } from '@/endpoints/report'

/**
 * QA-25 (int-слой): контракт премодерации user-submissions (EU-10/DSA, инвариант №4).
 *  - аноним может прислать submission БЕЗ аккаунта и email через /submit;
 *  - статус ВСЕГДА pending, прямой create в обход проверки закрыт;
 *  - до модерации submissions не читаются публично;
 *  - одобряет только editor.
 */

const RUN = `qa25-${Date.now()}`

let payload: Payload
let editor: { id: number | string; email: string; role: 'editor'; collection: 'users' }

async function submit(message: string, extra: Record<string, string> = {}, ip = '192.0.2.1') {
  const request = new Request('http://localhost:3000/api/user-submissions/submit', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ submissionType: 'report', message, ...extra }),
  })
  return submitReport.handler(Object.assign(request, { payload }) as unknown as PayloadRequest)
}

beforeAll(async () => {
  vi.stubEnv('TURNSTILE_SITE_KEY', '')
  vi.stubEnv('TURNSTILE_SECRET_KEY', '')
  payload = await getPayload({ config: await config })
  const doc = await payload.create({
    collection: 'users',
    data: { email: `${RUN}-editor@test.local`, password: `pw-${RUN}`, role: 'editor' },
  })
  editor = { id: doc.id, email: doc.email, role: 'editor', collection: 'users' }
}, 120_000)

afterAll(async () => {
  vi.unstubAllEnvs()
  if (!payload) return
  const removed = await payload.delete({
    collection: 'user-submissions',
    where: { content: { like: `${RUN}` } },
  })
  if (removed.docs.length) {
    await payload.delete({
      collection: 'moderation-events',
      where: { submissionId: { in: removed.docs.map(({ id }) => id) } },
    })
  }
  await payload.delete({ collection: 'users', where: { email: { like: `${RUN}-` } } })
  await payload.db.destroy?.()
}, 120_000)

describe('премодерация user-submissions', () => {
  it('аноним отправляет без аккаунта; статус по умолчанию pending', async () => {
    const message = `${RUN} обычная заявка`
    const response = await submit(message, { nick: '@test_handle' })
    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({ accepted: true })
    const { docs } = await payload.find({
      collection: 'user-submissions',
      where: { content: { equals: message } },
      user: editor,
      overrideAccess: false,
    })
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({
      submissionType: 'report',
      contactHandle: '@test_handle',
      status: 'pending',
    })
  })

  it('статус нельзя подменить ни в форме, ни через прямой create', async () => {
    const message = `${RUN} попытка самоодобрения`
    expect((await submit(message, { status: 'approved' })).status).toBe(400)
    await expect(
      payload.create({
        collection: 'user-submissions',
        data: { submissionType: 'report', content: message, status: 'approved' },
        context: { verifiedReport: true },
        overrideAccess: false,
      }),
    ).rejects.toMatchObject({ name: 'Forbidden' })
    expect(
      (
        await payload.count({
          collection: 'user-submissions',
          where: { content: { equals: message } },
        })
      ).totalDocs,
    ).toBe(0)
  })

  it('связывает правку по slug только с опубликованным центром', async () => {
    const center = await payload.create({
      collection: 'rescue-centers',
      data: { name: RUN, slug: RUN, country: 'Test', _status: 'published', status: 'needs_check' },
    })
    try {
      const message = `${RUN} исправление`
      const response = await submit(message, { submissionType: 'correction', center: RUN })
      expect(response.status).toBe(201)
      const { docs } = await payload.find({
        collection: 'user-submissions',
        where: { content: { equals: message } },
      })
      expect(docs[0]).toMatchObject({
        relatedCollection: 'rescue-centers',
        relatedId: String(center.id),
        status: 'pending',
      })
    } finally {
      await payload.delete({ collection: 'rescue-centers', id: center.id })
    }
  })

  it('шестая попытка за минуту не попадает в очередь', async () => {
    const message = `${RUN} частые заявки`
    for (let i = 0; i < 6; i++) {
      const res = await submit(message, {}, `198.51.100.${i}, 192.0.2.99`)
      expect(res.status).toBe(i < 5 ? 201 : 429)
    }
    expect(
      (
        await payload.count({
          collection: 'user-submissions',
          where: { content: { equals: message } },
        })
      ).totalDocs,
    ).toBe(5)
  })

  it('аноним не может одобрить и через update', async () => {
    const created = await payload.create({
      collection: 'user-submissions',
      data: { submissionType: 'report', content: `${RUN} для update-попытки` },
      user: editor,
      overrideAccess: false,
    })
    await expect(
      payload.update({
        collection: 'user-submissions',
        id: created.id,
        data: { status: 'approved' },
        user: undefined,
        overrideAccess: false,
      }),
    ).rejects.toMatchObject({ name: 'Forbidden' })
  })

  it('до модерации не читается публично (Forbidden для анонима)', async () => {
    await expect(
      payload.find({ collection: 'user-submissions', overrideAccess: false, user: undefined }),
    ).rejects.toMatchObject({ name: 'Forbidden' })
  })

  it('editor одобряет (человеческая модерация работает)', async () => {
    const created = await payload.create({
      collection: 'user-submissions',
      data: { submissionType: 'report', content: `${RUN} на одобрение` },
      user: editor,
      overrideAccess: false,
    })
    const approved = await payload.update({
      collection: 'user-submissions',
      id: created.id,
      data: { status: 'approved' },
      user: editor,
      overrideAccess: false,
    })
    expect(approved.status).toBe('approved')
  })
})

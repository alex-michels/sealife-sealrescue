import { randomUUID } from 'node:crypto'
import { createLocalReq, getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, expect, it } from 'vitest'
import config from '@/payload.config'
import { reactionKey, type ReactionEmoji } from '@/content/reactions'
import { incrementReaction } from '@/endpoints/reactions'
import type { Content } from '@/payload-types'

let payload: Payload
const ids: number[] = []
let requestId = 0

beforeAll(async () => {
  payload = await getPayload({ config })
}, 120_000)

afterAll(async () => {
  if (!payload || !ids.length) return
  await payload.delete({ collection: 'reactions', where: { key: { in: ids.map(reactionKey) } } })
  await payload.delete({ collection: 'content', where: { id: { in: ids } } })
}, 60_000)

async function fixture(type: Content['type'] = 'article', draft = false) {
  const { id } = await payload.create({
    collection: 'content',
    locale: 'en',
    data: {
      type,
      slug: 'reactions-' + randomUUID(),
      title: 'Test item',
      _status: draft ? 'draft' : 'published',
    },
  })
  ids.push(id)
  return id
}

async function react(contentId: number, locale = 'en', emoji: ReactionEmoji = '🦭') {
  const url = 'http://localhost:3000/api/reactions/increment'
  const headers = new Headers({
    'content-type': 'application/json',
    origin: 'http://localhost:3000',
    host: 'localhost:3000',
    'x-forwarded-for': '192.0.2.' + ++requestId,
  })
  const { body } = new Request(url, {
    method: 'POST',
    body: JSON.stringify({ contentId, locale, emoji }),
  })
  const req = await createLocalReq({ req: { headers, url, method: 'POST', body } }, payload)
  return incrementReaction.handler(req)
}

async function counters(id: number) {
  const { docs } = await payload.find({
    collection: 'reactions',
    overrideAccess: false,
    depth: 0,
    where: { key: { equals: reactionKey(id) } },
  })
  return docs.map(({ emoji, count }) => ({ emoji, count }))
}

it('serializes competing first votes, sharing counts between translations without losing writes', async () => {
  const id = await fixture()
  await payload.update({
    collection: 'content',
    id,
    locale: 'ru',
    data: { title: 'Тестовый материал', _status: 'published' },
  })
  const replies = await Promise.all(
    Array.from({ length: 12 }, (_, i) => react(id, i % 2 ? 'en' : 'ru')),
  )
  expect(replies.map((r) => r.status)).toEqual(Array(12).fill(200))
  const totals = await Promise.all(
    replies.map(async (reply) => (await reply.json()).count as number),
  )
  expect(totals.sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1))
  expect(await counters(id)).toEqual([{ emoji: '🦭', count: 12 }])
  expect((await react(id, 'ru', '❤️')).status).toBe(200)
  expect(await counters(id)).toContainEqual({ emoji: '❤️', count: 1 })
}, 60_000)

it('allows news and memes but excludes drafts, pages, missing translations and unknown IDs', async () => {
  for (const type of ['meme', 'news'] as const) {
    const id = await fixture(type)
    expect((await react(id, 'ru')).status).toBe(404)
    expect((await react(id)).status).toBe(200)
    expect(await counters(id)).toEqual([{ emoji: '🦭', count: 1 }])
  }
  for (const id of [await fixture('page'), await fixture('article', true), 2147483647]) {
    expect((await react(id)).status).toBe(404)
    expect(await counters(id)).toEqual([])
  }
}, 60_000)

it('keeps direct writes staff-only and refuses fractional, duplicate and overflowing counts', async () => {
  const id = await fixture()
  const data = { key: reactionKey(id), emoji: '🦭', count: 10 }
  await expect(
    payload.create({ collection: 'reactions', overrideAccess: false, data }),
  ).rejects.toMatchObject({ name: 'Forbidden' })
  for (const count of [-1, 0.1]) {
    await expect(
      payload.create({ collection: 'reactions', data: { ...data, count } }),
    ).rejects.toMatchObject({ name: 'ValidationError' })
  }
  await payload.create({
    collection: 'reactions',
    data: { ...data, count: Number.MAX_SAFE_INTEGER },
  })
  await expect(payload.create({ collection: 'reactions', data })).rejects.toThrow()
  expect((await react(id)).status).toBe(503)
  expect(await counters(id)).toEqual([{ emoji: '🦭', count: Number.MAX_SAFE_INTEGER }])
}, 60_000)

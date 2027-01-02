// @vitest-environment node
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { getPayload } from 'payload'
import { it, expect, vi } from 'vitest'
import config from '@/payload.config'
import { deliverySources } from '@/media/delivery'
import { checkDelivery } from '@/media/deliveryProbe'

const capture = vi.hoisted(() => new Map<string, Buffer>())
vi.mock('@/media/variantStore', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/media/variantStore')>()
  return {
    ...original,
    openStore: () => ({
      async put(key: string, bytes: Buffer) {
        capture.set(key, bytes)
      },
      async remove(key: string) {
        capture.delete(key)
      },
      close() {},
    }),
  }
})

it('M0-T04 · create, edit, replace and delete a real upload against an in-memory object store', async () => {
  for (const [k, v] of Object.entries({
    MEDIA_STORAGE: 'contabo-eu',
    MEDIA_BUCKET: 'fixtures',
    MEDIA_ACCESS_KEY: 'test',
    MEDIA_SECRET_KEY: 'fixture',
  }))
    vi.stubEnv(k, v)
  const payload = await getPayload({ config })
  const alt = 'media-fixture-' + randomUUID()
  const file = async (width: number) => {
    const data = await sharp({
      create: { width, height: 200, channels: 4, background: { r: 0, g: 75, b: 85, alpha: 0.4 } },
    })
      .withExifMerge({ IFD0: { ImageDescription: 'must-not-leak' } })
      .png()
      .toBuffer()
    return { data, mimetype: 'image/png', name: randomUUID() + '.png', size: data.length }
  }
  try {
    const forged = randomUUID()
    const first = await payload.create({
      collection: 'media',
      locale: 'en',
      file: await file(400),
      data: { alt, deliveryKey: forged },
    })
    expect(first.deliveryKey).toBeTruthy()
    expect(first.deliveryKey).not.toBe(forged)
    expect(first.url).not.toContain('contabo')
    expect(deliverySources(first, 'sealife', true)).toHaveLength(3)
    expect(capture.size).toBe(6)
    for (const [key, data] of capture) {
      expect(key).toMatch(
        new RegExp('^covers/v1/' + first.deliveryKey + '/(320|400)[.](avif|jpeg|webp)$'),
      )
      const meta = await sharp(data).metadata()
      expect(meta.width).toBe(Number(key.split('/').pop()?.split('.')[0]))
      expect(meta.format).toBe(key.endsWith('.avif') ? 'heif' : key.split('.').pop())
      expect(meta.exif).toBeUndefined()
      expect(data.includes('must-not-leak')).toBe(false)
    }
    // Feed the real upload outputs to the same probe used to validate both CDN aliases.
    const request: typeof fetch = async (target) => {
      const path = new URL(String(target)).pathname.slice(1)
      const data = capture.get(path)
      if (!data) throw Error('Missing fixture')
      return new Response(new Uint8Array(data), {
        headers: {
          'content-type': 'image/' + path.split('.').at(-1),
          'content-length': String(data.length),
        },
      })
    }
    if (!first.deliveryKey) throw Error('Expected generated key')
    const checks = []
    for await (const row of checkDelivery(first.deliveryKey, 400, request)) checks.push(row.status)
    expect(checks).toEqual(Array(12).fill('OK'))
    const edit = await payload.update({
      collection: 'media',
      locale: 'ru',
      id: first.id,
      data: { alt: 'Фото', deliveryKey: forged },
    })
    expect(edit.deliveryKey).toBe(first.deliveryKey)
    expect(capture.size).toBe(6)
    vi.stubEnv('MEDIA_STORAGE', 'local')
    try {
      await expect(payload.delete({ collection: 'media', id: first.id })).rejects.toThrow(
        'Enable EU media',
      )
      await expect(payload.findByID({ collection: 'media', id: first.id })).resolves.toMatchObject({
        deliveryKey: first.deliveryKey,
      })
      expect(capture.size).toBe(6)
    } finally {
      vi.stubEnv('MEDIA_STORAGE', 'contabo-eu')
    }
    const replacement = await payload.update({
      collection: 'media',
      locale: 'en',
      id: first.id,
      file: await file(210),
      data: { alt },
    })
    expect(replacement.deliveryKey).not.toBe(first.deliveryKey)
    expect(capture.size).toBe(3)
    for (const name of capture.keys()) expect(name).toContain(replacement.deliveryKey)
    await payload.delete({ collection: 'media', id: first.id })
    expect(capture.size).toBe(0)
  } finally {
    await payload.delete({ collection: 'media', locale: 'en', where: { alt: { equals: alt } } })
    await payload.db.destroy?.()
    vi.unstubAllEnvs()
    capture.clear()
  }
}, 120000)

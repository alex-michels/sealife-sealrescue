import { randomUUID } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { it, expect, vi } from 'vitest'
import sharp from 'sharp'
import { deliveryWidths, deliverySources, objectKey, localCandidates } from '@/media/delivery'
import { storeConfig, openStore } from '@/media/variantStore'
import { uploadVariants } from '@/media/variantHooks'

const credentials = {
  MEDIA_STORAGE: 'contabo-eu',
  MEDIA_BUCKET: 'fixtures',
  MEDIA_ACCESS_KEY: 'test-access',
  MEDIA_SECRET_KEY: 'test-secret',
}
const key = randomUUID()

it('M0-T04 · the only supported remote is the EU endpoint with explicit credentials and path-style buckets', () => {
  expect(storeConfig({})).toBeNull()
  expect(storeConfig({ MEDIA_STORAGE: 'local' })).toBeNull()
  for (const invalid of [
    { MEDIA_STORAGE: 's3' },
    { MEDIA_BUCKET: '../media' },
    { MEDIA_SECRET_KEY: '' },
    { MEDIA_BUCKET: 'bad.name' },
  ]) {
    expect(() => storeConfig({ ...credentials, ...invalid })).toThrow('Invalid EU media')
  }
  const config = storeConfig({ ...credentials, MEDIA_ENDPOINT: 'https://example.test' })
  expect(config).toMatchObject({
    endpoint: 'https://eu2.contabostorage.com',
    region: 'default',
    forcePathStyle: true,
    Bucket: 'fixtures',
  })
  expect(() => openStore({})).toThrow('disabled')
  openStore(credentials).close()
})

it('M0-T04 · no stretching, invalid paths or provider URLs in public picture candidates', () => {
  expect(deliveryWidths(null)).toEqual([])
  expect(deliveryWidths(150)).toEqual([150])
  expect(deliveryWidths(961)).toEqual([320, 640, 960, 961])
  expect(deliveryWidths(2400)).toEqual([320, 640, 960, 1280, 1920])
  expect(deliverySources({ width: 1920, deliveryKey: '../../private' }, 'sealife', true)).toEqual(
    [],
  )
  expect(() => objectKey('a/b', 320, 'webp')).toThrow()
  expect(deliverySources({ width: 320, deliveryKey: key }, 'sealife', false)).toEqual([])
  for (const site of ['sealife', 'sealrescue'] as const) {
    const all = deliverySources({ width: 720, deliveryKey: key }, site, true)
    expect(all.map((r) => r.type)).toEqual(['image/avif', 'image/webp', 'image/jpeg'])
    expect(all[0].srcSet).toBe(
      [320, 640, 720]
        .map((w) => `https://assets.${site}.info/covers/v1/${key}/${w}.avif ${w}w`)
        .join(', '),
    )
  }
  const img = { url: '/api/media/file/a.webp', width: 1230 }
  expect(localCandidates(img)).toBeUndefined()
  expect(
    localCandidates({
      ...img,
      sizes: {
        card: { url: '/api/media/file/b.webp', width: 800 },
        thumbnail: { url: 'https://invalid.test/x', width: 400 },
      },
    }),
  ).toBe('/api/media/file/b.webp 800w, /api/media/file/a.webp 1230w')
})

it('M0-T04 · reject unsafe names before reading and clean up partial writes without logging provider errors', async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'm04-cover-'))
  const store = { put: vi.fn(async () => {}), remove: vi.fn(async () => {}), close: vi.fn() }
  const doc = { filename: 'fixture.webp', width: 10, deliveryKey: key }
  try {
    for (const filename of ['../test.webp', 'nested\\\\test.webp', 'file.png'])
      await expect(uploadVariants(folder, { ...doc, filename }, store)).rejects.toThrow()
    await writeFile(
      path.join(folder, doc.filename),
      await sharp({ create: { width: 10, height: 6, channels: 3, background: 'white' } })
        .webp()
        .toBuffer(),
    )
    await expect(uploadVariants(folder, { ...doc, width: 20 }, store)).rejects.toThrow(
      'Unexpected image',
    )
    store.put.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('private token'))
    await expect(uploadVariants(folder, doc, store)).rejects.toThrow(
      'Could not mirror media variants',
    )
    expect(store.remove.mock.calls).toEqual([
      [objectKey(key, 10, 'avif')],
      [objectKey(key, 10, 'webp')],
    ])
  } finally {
    await rm(path.join(folder, doc.filename), { force: true })
    const { rmdir } = await import('node:fs/promises')
    await rmdir(folder)
  }
})

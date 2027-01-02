import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { expect, it, vi } from 'vitest'
import { checkDelivery } from '@/media/deliveryProbe'
import type { DeliveryFormat } from '@/media/delivery'

const key = randomUUID()
const picture = (color = 'blue', width = 32) =>
  sharp({ create: { width, height: 24, channels: 3, background: color } })

function reply(data: Buffer, format: string, headers: Record<string, string> = {}) {
  return new Response(new Uint8Array(data), {
    headers: {
      'content-type': 'image/' + format,
      'content-length': String(data.length),
      ...headers,
    },
  })
}
async function inspect(request: typeof fetch) {
  const rows = []
  for await (const row of checkDelivery(key, 32, request)) rows.push(row)
  return rows
}

it('M0-T04 · checks real AVIF, JPEG and WebP for the same object on both fixed origins', async () => {
  const request = vi.fn<typeof fetch>(async (url) => {
    const format = String(url).split('.').at(-1) as DeliveryFormat
    return reply(await picture().toFormat(format).toBuffer(), format)
  })
  const results = await inspect(request)
  expect(request).toHaveBeenCalledTimes(6)
  expect(results.map((r) => r.status)).toEqual(Array(6).fill('OK'))
  for (const [url, init] of request.mock.calls) {
    const target = new URL(String(url))
    expect(['https://assets.sealife.info', 'https://assets.sealrescue.info']).toContain(
      target.origin,
    )
    expect(target.pathname.startsWith('/covers/v1/' + key + '/32.')).toBe(true)
    expect(init).toMatchObject({ credentials: 'omit', redirect: 'error' })
    expect(init?.signal).toBeInstanceOf(AbortSignal)
  }
  expect(JSON.stringify(results)).not.toContain(key)
})

it('M0-T04 · disagrees on same-sized pictures and never logs object keys or server messages', async () => {
  const rows = await inspect(async (url) => {
    if (!String(url).endsWith('.jpeg')) throw Error('private service ' + key)
    const color = String(url).includes('sealrescue') ? 'black' : 'white'
    return reply(await picture(color).jpeg().toBuffer(), 'jpeg')
  })
  expect(rows.map((r) => r.status)).toEqual([
    'FAILED',
    'FAILED',
    'FAILED',
    'FAILED',
    'MISMATCH',
    'MISMATCH',
  ])
  expect(JSON.stringify(rows)).not.toContain(key)
  expect(JSON.stringify(rows)).not.toContain('private')
  expect(JSON.stringify(rows)).not.toContain('digest')
})

it('M0-T04 · rejects cookies, wrong sizes and types, private metadata and truncated bodies', async () => {
  const normal = await picture().jpeg().toBuffer()
  const wrong = await picture('black', 31).jpeg().toBuffer()
  const tagged = await picture()
    .withExif({ IFD0: { ImageDescription: 'private' } })
    .jpeg()
    .toBuffer()
  const samples = [
    reply(normal, 'jpeg', { 'set-cookie': 'id=private' }),
    reply(normal, 'webp'),
    reply(normal, 'jpeg', { 'content-length': String(normal.length + 1) }),
    reply(normal, 'jpeg', { 'content-length': '12000001' }),
    reply(normal, 'jpeg', { 'content-length': '3e2' }),
    reply(wrong, 'jpeg'),
    reply(tagged, 'jpeg'),
    reply(normal.subarray(0, normal.length - 12), 'jpeg'),
    new Response(null, { status: 404 }),
  ]
  for (const response of samples) {
    const rows = await inspect(async (url) => {
      if (String(url).includes('sealife.info') && String(url).endsWith('.jpeg')) return response
      return new Response(null, { status: 503 })
    })
    expect(rows.every((r) => r.status === 'FAILED')).toBe(true)
  }
})

it('M0-T04 · cancels on the first extra chunk and still checks the other host', async () => {
  const cancel = vi.fn()
  const short = new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array([0, 1]))
        controller.enqueue(new Uint8Array([2]))
      },
      cancel,
    }),
    { headers: { 'content-type': 'image/webp', 'content-length': '2' } },
  )
  const image = await picture().webp().toBuffer()
  const results = await inspect(async (url) => {
    if (!String(url).endsWith('.webp')) return new Response(null, { status: 503 })
    return String(url).includes('sealife.info') ? short : reply(image, 'webp')
  })
  expect(cancel).toHaveBeenCalledOnce()
  expect(results.filter((r) => r.format === 'webp').map((r) => r.status)).toEqual(['FAILED', 'OK'])
})

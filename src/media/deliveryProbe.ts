import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { deliveryWidths, formats, objectKey, type DeliveryFormat } from './delivery'
import { siteIds, sites } from '../site/config'

// Only used by the operator's delivery check. Read at most one variant at a time.
async function imageDigest(response: Response, width: number, format: DeliveryFormat) {
  const size = response.headers.get('content-length') ?? ''
  const length = Number(size)
  const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (
    !response.body ||
    response.status !== 200 ||
    response.redirected ||
    mime !== 'image/' + format ||
    response.headers.has('set-cookie') ||
    !/^[0-9]+$/.test(size) ||
    length < 1 ||
    length > 12_000_000
  ) {
    await response.body?.cancel()
    throw Error('Invalid response')
  }

  // The actual body (e.g. after decompression) can be larger than Content-Length.
  const reader = response.body.getReader()
  const data = Buffer.alloc(length)
  let used = 0
  try {
    while (true) {
      const part = await reader.read()
      if (part.done) break
      if (used + part.value.byteLength > length) {
        await reader.cancel()
        throw Error('Image exceeds reported length')
      }
      data.set(part.value, used)
      used += part.value.byteLength
    }
  } finally {
    reader.releaseLock()
  }
  if (used !== length) throw Error('Incomplete response')

  const image = sharp(data, { limitInputPixels: 64_000_000, failOn: 'warning' })
  const meta = await image.metadata()
  const expected =
    format === 'avif'
      ? meta.format === 'heif' && meta.compression === 'av1'
      : meta.format === format
  if (
    !expected ||
    meta.width !== width ||
    meta.exif ||
    meta.xmp ||
    meta.iptc ||
    (meta.pages ?? 1) !== 1
  )
    throw Error('Unexpected image')
  // An intact header alone is insufficient to confirm that the pixels can be decoded.
  await image.resize(1, 1, { fit: 'fill' }).raw().toBuffer()
  return createHash('sha256').update(data).digest('hex')
}

export async function* checkDelivery(key: string, originalWidth: number, request: typeof fetch) {
  for (const width of deliveryWidths(originalWidth)) {
    for (const format of formats) {
      const path = objectKey(key, width, format)
      const pair = []
      for (const site of siteIds) {
        const host = 'assets.' + sites[site].domain
        const started = Date.now()
        let digest: string | null = null
        try {
          const response = await request('https://' + host + '/' + path, {
            redirect: 'error',
            signal: AbortSignal.timeout(12000),
            credentials: 'omit',
          })
          digest = await imageDigest(response, width, format)
        } catch {
          // A provider error can contain the object key or other request details.
        }
        pair.push({ host, digest, elapsed: Date.now() - started })
      }
      // Both aliases serve the same object. Neither is a trusted reference if the two disagree.
      const mismatch =
        pair.every((item) => item.digest !== null) && pair[0].digest !== pair[1].digest
      for (const { host, digest, elapsed } of pair) {
        yield {
          host,
          width,
          format,
          elapsed,
          status: !digest ? 'FAILED' : mismatch ? 'MISMATCH' : 'OK',
        }
      }
    }
  }
}

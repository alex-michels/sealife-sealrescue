import sharp from 'sharp'
import { z } from 'zod'
import { formats, objectKey, deliveryWidths } from '../src/media/delivery'
import { sites } from '../src/site/config'

const params = z
  .tuple([z.uuid(), z.coerce.number().int().min(1).max(2400)])
  .safeParse(process.argv.slice(2))

if (!params.success) {
  console.error('Supply one public test image key and the original stored width.')
  process.exitCode = 1
} else {
  const [key, originalWidth] = params.data
  for (const { domain } of Object.values(sites)) {
    const host = 'assets.' + domain
    for (const width of deliveryWidths(originalWidth)) {
      for (const format of formats) {
        const started = Date.now()
        try {
          const r = await fetch('https://' + host + '/' + objectKey(key, width, format), {
            redirect: 'error',
            signal: AbortSignal.timeout(12000),
            credentials: 'omit',
          })
          const length = Number(r.headers.get('content-length'))
          if (
            r.status !== 200 ||
            r.headers.get('content-type')?.split(';')[0] !== 'image/' + format ||
            r.headers.has('set-cookie') ||
            !Number.isSafeInteger(length) ||
            length < 1 ||
            length > 12_000_000
          ) {
            await r.body?.cancel()
            throw Error()
          }
          const bytes = await r.arrayBuffer()
          const meta = await sharp(new Uint8Array(bytes), {
            limitInputPixels: 64_000_000,
          }).metadata()
          if (
            bytes.byteLength !== length ||
            meta.width !== width ||
            meta.format !== (format === 'avif' ? 'heif' : format) ||
            meta.exif ||
            meta.xmp
          )
            throw Error()
          console.log(host, width, format, 'OK', Date.now() - started, 'ms')
        } catch {
          console.error(host, width, format, 'FAILED')
          process.exitCode = 1
        }
      }
    }
  }
}

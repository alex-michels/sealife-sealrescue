import type { Media } from '../payload-types'
import { sites, type SiteId } from '../site/config'

export const formats = ['avif', 'webp', 'jpeg'] as const
export type DeliveryFormat = (typeof formats)[number]

/** Width descriptors always reflect output pixels. Never upscale small uploads. */
export function deliveryWidths(width: number | null | undefined): number[] {
  if (!width || !Number.isSafeInteger(width) || width < 1) return []
  return [...new Set([320, 640, 960, 1280, 1920].map((w) => Math.min(w, width)))]
}

export function validDeliveryKey(key: unknown): key is string {
  return typeof key === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(key)
}
export function objectKey(key: string, width: number, format: DeliveryFormat) {
  if (
    !validDeliveryKey(key) ||
    !Number.isSafeInteger(width) ||
    width < 1 ||
    width > 1920 ||
    !formats.includes(format)
  )
    throw Error('Invalid media variant')
  return `covers/v1/${key}/${width}.${format}`
}

export function deliverySources(
  image: Pick<Media, 'deliveryKey' | 'width'>,
  site: SiteId,
  enabled: boolean,
) {
  const key = image.deliveryKey
  const widths = deliveryWidths(image.width)
  if (!enabled || !validDeliveryKey(key) || !widths.length) return []
  const origin = 'https://assets.' + sites[site].domain
  return formats.map((format) => ({
    type: 'image/' + format,
    srcSet: widths
      .map((width) => `${origin}/${objectKey(key, width, format)} ${width}w`)
      .join(', '),
  }))
}

export function localCandidates(image: Pick<Media, 'sizes' | 'url' | 'width'>) {
  const byWidth = new Map<number, string>()
  for (const item of [...Object.values(image.sizes ?? {}), image]) {
    const width = item?.width
    if (!width || width < 1 || !Number.isSafeInteger(width) || !item.url) continue
    if (!item.url.startsWith('/api/media/file/') || /[\s,]/.test(item.url)) continue
    byWidth.set(width, item.url)
  }
  if (byWidth.size < 2) return undefined
  return [...byWidth]
    .sort(([a], [b]) => a - b)
    .map(([width, url]) => `${url} ${width}w`)
    .join(', ')
}

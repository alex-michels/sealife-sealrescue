import { getPayload } from 'payload'
import config from '@payload-config'
import { z } from 'zod'
import { locales } from '@/i18n/config'
import { translatedWhere } from '@/i18n/translated'
import { resolveSiteId } from '@/site/config'
import { cardCollections, publicCard } from '@/site/shareCardPath'
import { renderShareCard } from '@/site/renderShareCard'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const paramsSchema = z.object({
  collection: z.enum(cardCollections),
  locale: z.enum(locales),
  id: z
    .string()
    .regex(/^[1-9]\d{0,9}$/)
    .transform(Number)
    .pipe(z.int().max(2147483647)),
  file: z.string().regex(/^[0-9a-f]{16}\.png$/),
})

const failure = (status: 404 | 503) =>
  new Response(null, { status, headers: { 'Cache-Control': 'no-store' } })

// Bounded per-process cache. Only reuse a render after checking current publication and locale.
const images = new Map<string, Promise<Uint8Array<ArrayBuffer>>>()
const maxImages = 32

export async function GET(
  request: Request,
  { params }: { params: Promise<{ locale: string; collection: string; id: string; file: string }> },
) {
  const parsed = paramsSchema.safeParse(await params)
  const url = new URL(request.url)
  if (
    !parsed.success ||
    resolveSiteId(request.headers.get('host')) !== 'sealife' ||
    url.searchParams.get('site') === 'sealrescue'
  )
    return failure(404)
  const { collection, locale, id, file } = parsed.data
  try {
    // Always use the anonymous published version, even if a crawler forwards preview cookies.
    const payload = await getPayload({ config })
    const { docs } = await payload.find({
      collection,
      locale,
      fallbackLocale: false,
      overrideAccess: false,
      draft: false,
      depth: 0,
      limit: 1,
      pagination: false,
      where: {
        and: [
          { id: { equals: id } },
          { _status: { equals: 'published' } },
          translatedWhere('title'),
        ],
      },
      select: { title: true, _status: true, ...(collection === 'content' && { type: true }) },
    })
    const card = docs[0] && publicCard(locale, collection, docs[0])
    if (!card || card.path !== `/share/${locale}/${collection}/${id}/${file}`) return failure(404)
    const headers = {
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Content-Type': 'image/png',
      'X-Content-Type-Options': 'nosniff',
      ETag: `W/"${file}"`,
    }
    if (request.headers.get('if-none-match') === headers.ETag)
      return new Response(null, { status: 304, headers })
    let image = images.get(card.path)
    if (!image) {
      image = renderShareCard(card)
      if (images.size >= maxImages) images.delete(images.keys().next().value!)
      images.set(card.path, image)
      image.catch(() => {
        if (images.get(card.path) === image) images.delete(card.path)
      })
    }
    return new Response(await image, { headers })
  } catch {
    return failure(503)
  }
}

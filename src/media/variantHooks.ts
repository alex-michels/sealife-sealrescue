import { randomUUID } from 'node:crypto'
import { lstat, readFile } from 'node:fs/promises'
import path from 'node:path'
import {
  APIError,
  type CollectionAfterChangeHook,
  type CollectionAfterDeleteHook,
  type CollectionBeforeDeleteHook,
  type CollectionBeforeChangeHook,
} from 'payload'
import sharp from 'sharp'
import type { Media } from '../payload-types'
import { deliveryWidths, formats, objectKey, validDeliveryKey } from './delivery'
import { openStore, storeConfig, type StoreEnv, type VariantStore } from './variantStore'

type StoredMedia = Pick<Media, 'filename' | 'width' | 'deliveryKey'>
function allObjects(doc: StoredMedia) {
  const key = doc.deliveryKey
  return validDeliveryKey(key)
    ? deliveryWidths(doc.width).flatMap((w) => formats.map((f) => objectKey(key, w, f)))
    : []
}

export async function uploadVariants(directory: string, doc: StoredMedia, store: VariantStore) {
  const { filename, deliveryKey: key } = doc
  const widths = deliveryWidths(doc.width)
  if (
    !validDeliveryKey(key) ||
    !widths.length ||
    !filename ||
    /[\\/:\0]/.test(filename) ||
    !filename.toLowerCase().endsWith('.webp')
  )
    throw Error('Missing local WebP')
  const file = path.join(directory, filename)
  if (!(await lstat(file)).isFile()) throw Error('Invalid media file')
  // Read the re-encoded original written by Payload, never req.file or a user URL.
  const data = await readFile(file)
  const meta = await sharp(data).metadata()
  if (meta.format !== 'webp' || meta.width !== doc.width) throw Error('Unexpected image')
  const written: string[] = []
  try {
    for (const width of widths) {
      const resized = sharp(data).resize({ width, withoutEnlargement: true })
      // At most one width in memory. JPEG uses a neutral background for transparency.
      for (const format of formats) {
        const worker = resized.clone()
        const buffer = await (
          format === 'avif'
            ? worker.avif({ quality: 55, effort: 3 })
            : format === 'jpeg'
              ? worker.flatten({ background: '#ffffff' }).jpeg({ quality: 82 })
              : worker.webp({ quality: 82 })
        ).toBuffer()
        const name = objectKey(key, width, format)
        written.push(name)
        await store.put(name, buffer, format)
      }
    }
  } catch {
    await Promise.allSettled(written.map((name) => store.remove(name)))
    throw Error('Could not mirror media variants')
  }
}

export function variantHooks(
  directory: string,
  env: StoreEnv = process.env,
  open: typeof openStore = openStore,
) {
  const select: CollectionBeforeChangeHook<Media> = ({ data, req, operation, originalDoc }) => {
    const replacing = operation === 'create' || Boolean(req.file)
    if (replacing && originalDoc?.deliveryKey && !storeConfig(env))
      throw new APIError('Enable EU media storage before replacing a mirrored cover.', 503)
    return {
      ...data,
      deliveryKey: replacing
        ? storeConfig(env)
          ? randomUUID()
          : null
        : (originalDoc?.deliveryKey ?? null),
    }
  }
  const upload: CollectionAfterChangeHook<Media> = async ({ doc, previousDoc }) => {
    if (doc.deliveryKey === previousDoc?.deliveryKey) return doc
    if (!doc.deliveryKey && !previousDoc?.deliveryKey) return doc
    if (!storeConfig(env)) throw new APIError('EU media storage unavailable.', 503)
    const store = open(env)
    try {
      if (doc.deliveryKey) await uploadVariants(directory, doc, store)
      if (previousDoc) await clean(previousDoc, store)
    } catch {
      throw new APIError('Could not prepare public cover variants.', 503)
    } finally {
      store.close()
    }
    return doc
  }
  async function clean(doc: StoredMedia, store: VariantStore) {
    for (const name of allObjects(doc)) await store.remove(name)
  }
  // Payload can remove the local file before afterDelete runs. Fail early when
  // a mirrored upload no longer has a configured store.
  const beforeRemove: CollectionBeforeDeleteHook = async ({ id, req }) => {
    if (storeConfig(env)) return
    const media = await req.payload.findByID({
      collection: 'media',
      id,
      depth: 0,
      req,
      overrideAccess: false,
      disableErrors: true,
      select: { deliveryKey: true },
    })
    if (media?.deliveryKey)
      throw new APIError('Enable EU media storage before removing this mirrored cover.', 503)
  }
  const remove: CollectionAfterDeleteHook<Media> = async ({ doc }) => {
    if (!doc.deliveryKey) return doc
    if (!storeConfig(env))
      throw new APIError('Enable EU media storage before removing this mirrored cover.', 503)
    const store = open(env)
    try {
      await clean(doc, store)
    } catch {
      throw new APIError('Review the media cleanup before retrying.', 503)
    } finally {
      store.close()
    }
    return doc
  }
  return {
    beforeChange: [select],
    afterChange: [upload],
    beforeDelete: [beforeRemove],
    afterDelete: [remove],
  }
}

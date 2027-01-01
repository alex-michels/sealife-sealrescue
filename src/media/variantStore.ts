import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { z } from 'zod'
import type { DeliveryFormat } from './delivery'

const storage = z.object({
  MEDIA_BUCKET: z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/),
  MEDIA_ACCESS_KEY: z.string().min(1).max(256).regex(/^\S+$/),
  MEDIA_SECRET_KEY: z.string().min(1).max(512).regex(/^\S+$/),
})
export type StoreEnv = Record<string, string | undefined>
export interface VariantStore {
  put: (key: string, data: Buffer, format: DeliveryFormat) => Promise<void>
  remove: (key: string) => Promise<void>
  close: () => void
}

export function storeConfig(env: StoreEnv) {
  if (!env.MEDIA_STORAGE || env.MEDIA_STORAGE === 'local') return null
  const parsed = storage.safeParse(env)
  if (env.MEDIA_STORAGE !== 'contabo-eu' || !parsed.success)
    throw Error('Invalid EU media storage configuration')
  return {
    Bucket: parsed.data.MEDIA_BUCKET,
    endpoint: 'https://eu2.contabostorage.com',
    region: 'default',
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED' as const,
    maxAttempts: 2,
    credentials: {
      accessKeyId: parsed.data.MEDIA_ACCESS_KEY,
      secretAccessKey: parsed.data.MEDIA_SECRET_KEY,
    },
  }
}

export function openStore(env: StoreEnv): VariantStore {
  const config = storeConfig(env)
  if (!config) throw Error('EU media storage is disabled')
  const { Bucket, ...options } = config
  const client = new S3Client(options)
  return {
    async put(Key, Body, format) {
      await client.send(
        new PutObjectCommand({
          Bucket,
          Key,
          Body,
          ContentType: 'image/' + format,
          ContentLength: Body.length,
          CacheControl: 'public, max-age=3600',
        }),
        { abortSignal: AbortSignal.timeout(15000) },
      )
    },
    async remove(Key) {
      await client.send(new DeleteObjectCommand({ Bucket, Key }), {
        abortSignal: AbortSignal.timeout(15000),
      })
    },
    close: () => client.destroy(),
  }
}

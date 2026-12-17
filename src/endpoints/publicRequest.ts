import { createHmac, randomBytes } from 'node:crypto'
import ipaddr from 'ipaddr.js'
import type { PayloadRequest } from 'payload'

/** Separate, bounded counters per endpoint on the single process behind Caddy. */
export function createMinuteLimiter(perMinute: number, totalPerMinute: number) {
  const clients = new Map<string, number>()
  let resetAt = 0
  let total = 0
  let salt = randomBytes(32)

  return function retryAfter(headers: Headers): number {
    const now = Date.now()
    if (now >= resetAt) {
      clients.clear()
      total = 0
      salt = randomBytes(32)
      resetAt = now + 60_000
    }
    const retry = Math.ceil((resetAt - now) / 1000)
    if (total >= totalPerMinute) return retry

    // Only the last hop supplied by our reverse proxy. Invalid/missing addresses share a bucket.
    const address = headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()
    const ip = address && ipaddr.isValid(address) ? ipaddr.process(address) : null
    const network = ip?.toByteArray().slice(0, 8) ?? [] // IPv4 or IPv6 /64
    const key = createHmac('sha256', salt).update(Uint8Array.from(network)).digest('hex')
    const count = clients.get(key) ?? 0
    if (count >= perMinute) return retry
    clients.set(key, count + 1)
    total++
    return 0
  }
}

/** Enforce the byte limit even for chunked bodies or an incorrect Content-Length. */
export async function readPublicJson(
  { headers, body }: Pick<PayloadRequest, 'headers' | 'body'>,
  maxBytes: number,
): Promise<{ status: 200; value: unknown } | { status: 400 | 413 | 415 }> {
  if (headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json')
    return { status: 415 }
  if (Number(headers.get('content-length')) > maxBytes) return { status: 413 }
  if (!body || body.locked) return { status: 400 }
  const reader = body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let text = ''
  let bytes = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) return { status: 200, value: JSON.parse(text + decoder.decode()) as unknown }
      bytes += value.byteLength
      if (bytes > maxBytes) {
        void reader.cancel().catch(() => {})
        return { status: 413 }
      }
      text += decoder.decode(value, { stream: true })
    }
  } catch {
    return { status: 400 }
  } finally {
    reader.releaseLock()
  }
}

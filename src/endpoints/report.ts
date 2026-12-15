import { createHmac, randomBytes } from 'node:crypto'
import ipaddr from 'ipaddr.js'
import type { Access, Endpoint } from 'payload'
import { z } from 'zod'
import { isEditor } from '../access/roles'
import { centerSlug, validHandle, validMessage } from '../report/fields'
import { verifyReportToken } from '../report/turnstile'

// One process behind Caddy. Limit attacks that rotate IPs as well as a single contributor.
const perMinute = 5
const totalPerMinute = 120
const clients = new Map<string, number>()
let resetAt = 0
let total = 0
let salt = randomBytes(32)

function retryAfter(headers: Headers): number {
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

const reportInput = z.strictObject({
  submissionType: z.enum(['correction', 'new_center', 'report']),
  message: z.string().trim().refine(validMessage),
  nick: z.string().trim().refine(validHandle).optional(),
  center: z.string().regex(centerSlug).optional(),
  token: z.string().trim().min(1).max(2048).optional(),
})

// A Symbol cannot be supplied via JSON, GraphQL variables, or URL parameters.
const verifiedReport = Symbol('verifiedReport')
export const canCreateSubmission: Access = (args) =>
  args.req.context?.verifiedReport === verifiedReport || isEditor(args)

const maxBytes = 16_384
const tooLarge = Symbol('tooLarge')

async function readJson(body: ReadableStream<Uint8Array> | null | undefined): Promise<unknown> {
  if (!body) return null
  const reader = body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let text = ''
  let bytes = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) return JSON.parse(text + decoder.decode()) as unknown
      bytes += value.byteLength
      if (bytes > maxBytes) {
        void reader.cancel().catch(() => {})
        return tooLarge
      }
      text += decoder.decode(value, { stream: true })
    }
  } catch {
    return null
  } finally {
    reader.releaseLock()
  }
}

function reply(status: number, retry?: number) {
  return Response.json(
    { accepted: status === 201 },
    {
      status,
      headers: { 'Cache-Control': 'no-store', ...(retry && { 'Retry-After': String(retry) }) },
    },
  )
}

/** POST /api/user-submissions/submit — the only public path into the moderation queue. */
export const submitReport: Endpoint = {
  method: 'post',
  path: '/submit',
  handler: async (req) => {
    const retry = retryAfter(req.headers)
    if (retry) return reply(429, retry)
    if (req.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json')
      return reply(415)
    if (Number(req.headers.get('content-length')) > maxBytes) return reply(413)
    const json = await readJson(req.body)
    if (json === tooLarge) return reply(413)
    const parsed = reportInput.safeParse(json)
    if (!parsed.success) return reply(400)
    const { submissionType, message, nick, token, center } = parsed.data
    const verification = await verifyReportToken(token)
    if (verification !== 'ok') return reply(verification === 'invalid' ? 403 : 503)

    try {
      // Only link a report to a publicly readable center, never to an arbitrary document ID.
      const related =
        center && submissionType !== 'new_center'
          ? (
              await req.payload.find({
                collection: 'rescue-centers',
                where: { slug: { equals: center } },
                limit: 1,
                depth: 0,
                select: { slug: true },
                overrideAccess: false,
              })
            ).docs[0]
          : undefined
      await req.payload.create({
        collection: 'user-submissions',
        overrideAccess: false,
        context: { verifiedReport },
        data: {
          submissionType,
          summary: message.split('\n')[0]!.slice(0, 100),
          content: message,
          contactHandle: nick || null,
          ...(related && { relatedCollection: 'rescue-centers', relatedId: String(related.id) }),
          status: 'pending',
        },
      })
      return reply(201)
    } catch {
      // Do not leak or log user data, tokens, or database exceptions.
      return reply(503)
    }
  },
}

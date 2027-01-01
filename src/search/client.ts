import { z } from 'zod'
import { readPublicText } from '../endpoints/publicRequest'
import type { SearchScope } from './catalog'
type Env = Record<string, string | undefined>
export const searchPageSize = 10

export function indexName({ site, locale }: SearchScope) {
  return 'sl_public_v1_' + site + '_' + locale
}

function config(env: Env, mode: 'read' | 'write') {
  if (mode === 'read' ? env.SEARCH_INDEX_KEY : env.SEARCH_QUERY_KEY) return null
  const token = mode === 'read' ? env.SEARCH_QUERY_KEY : env.SEARCH_INDEX_KEY
  const port = env.SEARCH_PORT
  if (
    !token ||
    !/^[a-zA-Z0-9_-]{20,128}$/.test(token) ||
    !port ||
    !/^[1-9]\d{3,4}$/.test(port) ||
    Number(port) > 65535 ||
    Number(port) < 1024
  )
    return null
  return { url: 'http://127.0.0.1:' + port, token }
}

export function searchEnabled(env: Env = process.env) {
  return Boolean(config(env, 'read'))
}
export type IndexRequest = (
  path: string,
  method: 'GET' | 'DELETE' | 'PATCH' | 'POST',
  body?: unknown,
) => Promise<unknown>

function bind(mode: 'read' | 'write', env: Env, send: typeof fetch): IndexRequest {
  const settings = config(env, mode)
  if (!settings) throw Error('Search disabled')
  return async (path, method, body) => {
    const response = await send(settings.url + path, {
      method,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(mode === 'read' ? 2200 : 15000),
      headers: {
        Authorization: 'Bearer ' + settings.token,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const raw = await readPublicText(response, 64000)
    if (raw.status !== 200) throw Error('Search response too large')
    const result: unknown = JSON.parse(raw.value)
    if (
      mode === 'write' &&
      method === 'GET' &&
      response.status === 404 &&
      z.object({ code: z.enum(['index_not_found', 'document_not_found']) }).safeParse(result)
        .success
    )
      return null
    if (!response.ok) throw Error('Search temporarily unavailable')
    return result
  }
}

/** Writer keys exist only in the operator process. Do not mount them into Next. */
export function indexRequest(env: Env = process.env, send: typeof fetch = fetch) {
  return bind('write', env, send)
}

const answer = z.object({
  hits: z
    .array(z.object({ id: z.string().regex(/^[a-z-]+_[1-9]\d{0,9}_[a-f0-9]{64}$/) }))
    .max(searchPageSize + 1),
})
export async function searchHints(
  scope: SearchScope,
  q: string,
  page: number,
  env: Env = process.env,
  send: typeof fetch = fetch,
) {
  const request = bind('read', env, send)
  const result = await request('/indexes/' + indexName(scope) + '/search', 'POST', {
    q,
    limit: searchPageSize + 1,
    offset: (page - 1) * searchPageSize,
    attributesToRetrieve: ['id'],
    matchingStrategy: 'all',
  })
  const { hits } = answer.parse(result)
  return {
    ids: hits.slice(0, searchPageSize).map((hit) => hit.id),
    more: page < 10 && hits.length > searchPageSize,
  }
}

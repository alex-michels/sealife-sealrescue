import { NextResponse, type NextRequest } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'
import { isLocale } from '@/i18n/config'
import { translatedWhere } from '@/i18n/translated'
import { isPreview } from '@/preview/state'
import { createMinuteLimiter, readPublicText, sameOrigin } from '@/endpoints/publicRequest'
import { judge, player, playerCookie, quizScope } from '@/content/quizRound'
import { recordScore, removeScore } from '@/content/quizStandings'

const retryAfter = createMinuteLimiter(15, 450)
type Params = Promise<{ site: string; locale: string; slug: string }>

export async function POST(request: NextRequest, { params }: { params: Params }) {
  const { site, locale, slug } = await params
  const fail = (status: number) =>
    new Response(null, { status, headers: { 'Cache-Control': 'no-store' } })
  if (site !== 'sealife' || !isLocale(locale) || !slug || (await isPreview())) return fail(404)
  if (!sameOrigin(request)) return fail(403)
  const type = request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()
  if (type !== 'application/x-www-form-urlencoded') return fail(415)

  const back = (query = '') =>
    new NextResponse(null, {
      status: 303,
      headers: {
        Location: '/' + locale + '/quizzes/' + encodeURIComponent(slug) + query + '#quiz-board',
        'Cache-Control': 'private, no-store',
      },
    })
  const retry = retryAfter(request.headers)
  if (retry) {
    const response = back('?rank=limited')
    response.headers.set('Retry-After', String(retry))
    return response
  }
  const body = await readPublicText(request, 4096)
  if (body.status !== 200) return fail(body.status)
  const form = new URLSearchParams(body.value)
  try {
    const payload = await getPayload({ config })
    const { docs } = await payload.find({
      collection: 'quizzes',
      locale,
      fallbackLocale: false,
      draft: false,
      overrideAccess: false,
      where: {
        and: [
          { slug: { equals: slug } },
          { _status: { equals: 'published' } },
          translatedWhere('title'),
        ],
      },
      depth: 0,
      limit: 1,
    })
    if (!docs[0]) return fail(404)
    const scope = quizScope(docs[0], locale)
    if (!scope) return back('?rank=stale')
    const cookie = request.cookies.get(playerCookie)?.value
    if (form.size === 1 && form.get('remove') === '1') {
      const identity = player(scope, cookie)
      if (identity) await removeScore(payload, scope, identity.key)
      return back()
    }
    const result = judge(scope, form)
    if (result.error) return back('?rank=' + result.error)
    const identity = player(scope, cookie, true)!
    if (!(await recordScore(payload, scope, identity.key, result))) return back('?rank=stale')
    // The practice URL is for review only. No ticket, identifier or score in the URL.
    const response = back('?' + result.review.toString())
    if (identity.cookie)
      response.cookies.set(playerCookie, identity.cookie, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        expires: new Date(scope.endsAt),
        path: '/' + locale + '/quizzes',
      })
    return response
  } catch {
    return back('?rank=unavailable')
  }
}

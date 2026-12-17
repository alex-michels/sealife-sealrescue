import type { NextRequest } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'
import { z } from 'zod'
import { isLocale } from '@/i18n/config'
import { createMinuteLimiter, sameOrigin, readPublicText } from '@/endpoints/publicRequest'
import { DAILY_COOKIE, dailyId, dailyToken, lifetime } from '@/daily/identity'
import { dailyAnswer, dailyEdition } from '@/daily/edition'
import { forgetStreak, recordDay } from '@/daily/streak'

const retryAfter = createMinuteLimiter(15, 500)
const answerFields = { revision: z.string().regex(/^[a-f0-9]{24}$/), answer: z.string().max(7) }
const changes = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('start'), ticket: z.string().max(150), ...answerFields }),
  z.strictObject({ action: z.literal('continue'), ...answerFields }),
  z.strictObject({ action: z.literal('forget') }),
])

// Native forms only. The visitor key is never sent in a URL.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ site: string; locale: string }> },
) {
  const { site, locale } = await params
  const headers = request.headers
  if (site !== 'sealife' || !isLocale(locale)) return new Response(null, { status: 404 })
  if (!sameOrigin(request)) return new Response(null, { status: 403 })
  const back = (query: string, cookie?: string) =>
    new Response(null, {
      status: 303,
      headers: {
        Location: `/${locale}/daily${query}#streak`,
        'Cache-Control': 'private, no-store',
        ...(cookie && { 'Set-Cookie': cookie }),
      },
    })
  if (retryAfter(headers)) return back('?notice=slow')
  if (headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded')
    return new Response(null, { status: 415 })
  const now = new Date()
  const attrs =
    '; Path=/; HttpOnly; SameSite=Lax' +
    (headers.get('origin')?.startsWith('https:') ? '; Secure' : '')
  const clear = DAILY_COOKIE + '=; Max-Age=0' + attrs
  try {
    const body = await readPublicText(request, 512)
    if (body.status !== 200) return new Response(null, { status: body.status })
    const form = new URLSearchParams(body.value)
    const data = changes.safeParse(Object.fromEntries(form))
    if (!data.success || form.size !== Object.keys(data.data).length)
      return new Response(null, { status: 400 })
    const change = data.data
    const id = dailyId('cookie', request.cookies.get(DAILY_COOKIE)?.value, now)
    const payload = await getPayload({ config })
    if (change.action === 'forget') {
      if (id) await forgetStreak(payload, id)
      return back('', clear)
    }

    const start = change.action === 'start'
    const visitor = start ? dailyId('start', change.ticket, now) : id
    if (!visitor || (start && id)) return back('?notice=stale')
    const edition = await dailyEdition(payload, locale, now)
    if (!dailyAnswer(edition, change.revision, change.answer)) return back('?notice=stale')
    const added = await recordDay(payload, visitor, edition.day, start)
    const query = `?revision=${edition.revision}&answer=${change.answer}`
    if (!added && !start) return back(query)
    return back(
      query,
      DAILY_COOKIE + '=' + dailyToken('cookie', now, visitor) + '; Max-Age=' + lifetime + attrs,
    )
  } catch {
    return back('?notice=failed')
  }
}

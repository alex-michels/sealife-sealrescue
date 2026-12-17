import { z } from 'zod'
import { sites } from '../site/config'
import { reportAction } from './fields'

export type ReportChallenge =
  { mode: 'unavailable' | 'local' } | { mode: 'turnstile'; siteKey: string }

// Evaluated at request time in the standalone server. Only this public subset goes into RSC props.
export function reportChallenge(): ReportChallenge {
  const siteKey = process.env.TURNSTILE_SITE_KEY?.trim()
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim()
  const local = process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test'
  if (local && !siteKey && !secret) return { mode: 'local' }
  // Cloudflare's documented dummy keys can always succeed. Never accept them on a public server.
  if (!siteKey || !secret || [siteKey, secret].some((key) => /^[123]x0{20}/.test(key))) {
    return { mode: 'unavailable' }
  }
  return { mode: 'turnstile', siteKey }
}

const domain = sites.sealrescue.domain
const verified = z.object({
  success: z.literal(true),
  action: z.literal(reportAction),
  hostname: z.enum([domain, `www.${domain}`]),
})

export async function verifyReportToken(token?: string): Promise<'ok' | 'invalid' | 'unavailable'> {
  const { mode } = reportChallenge()
  if (mode === 'local') return 'ok'
  if (mode === 'unavailable') return 'unavailable'
  if (!token) return 'invalid'
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({
        secret: process.env.TURNSTILE_SECRET_KEY!.trim(),
        response: token,
      }),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
    })
    if (!response.ok) return 'unavailable'
    return verified.safeParse(await response.json()).success ? 'ok' : 'invalid'
  } catch {
    return 'unavailable'
  }
}

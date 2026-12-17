import { cache } from 'react'
import { getPayload } from 'payload'
import config from '@payload-config'
import type { Locale } from '../i18n/config'
import { resolveGuidance } from './guidance'

/** Никаких подстановок из соседней локали, даже при недоступности CMS. */
export const readGuidance = cache(async (locale: Locale) => {
  try {
    const payload = await getPayload({ config })
    const copy = await payload.findGlobal({
      slug: 'rescue-guidance',
      locale,
      fallbackLocale: false,
      overrideAccess: false,
      depth: 0,
    })
    return resolveGuidance(locale, copy)
  } catch {
    console.warn('Cannot read rescue-guidance. Serving built-in guidance for', locale)
    return resolveGuidance(locale)
  }
})

import { createHash } from 'node:crypto'
import { z } from 'zod'
import { chromeLocale, routeLocales, type RouteLocale } from '../i18n/config'
import { cookieNoticeText } from '../i18n/ui'
import { reportCopy } from '../i18n/report'
import { aiTransparency, englishTransparencyLink } from './aiTransparency'
import { CONSENT_VERSION } from './consentVersion'
import { legalSlugs } from './legalRoutes'
import { draftNote, legalDocs, legalNav, type LegalDocKey } from './legal'
import { consentLogNotice } from './consentLogNotice'
import { reactionStorage } from './reactionStorage'

/** Keep every text used for a release decision visible to the same structural checks. */
export function legalSupplement(lang: RouteLocale) {
  const ui = chromeLocale(lang)
  const log = consentLogNotice[lang]
  const memory = reactionStorage[lang]
  const ai = aiTransparency(ui)
  return {
    cookies: [...cookieNoticeText(ui), log.heading, ...log.paragraphs],
    reactions: [memory.heading, ...memory.paragraphs],
    ai:
      lang === 'de'
        ? [englishTransparencyLink.href, englishTransparencyLink.label]
        : [
            ai.title,
            ai.lead,
            ...ai.items.flatMap(({ label, explanation }) => [label, explanation]),
            ai.close,
          ],
    navigation: [...legalNav[lang].map((item) => item.label), reportCopy[ui].heading],
  }
}

export type LegalSnapshot = {
  docs: typeof legalDocs
  warnings: typeof draftNote
  supplements?: Partial<Record<RouteLocale, ReturnType<typeof legalSupplement>>>
}
const current: LegalSnapshot = { docs: legalDocs, warnings: draftNote }
const parts: LegalDocKey[] = ['legalNotice', 'terms', 'privacy']
const placeholder =
  /\[[^\]]*\]|(?:^|\W)example\.(?:org|net|com)\b|\.invalid\b|\b(?:TODO|TBD|FIXME)\b/i
const platform = /(?:ec\.europa\.eu\/(?:consumers\/)?odr|webgate\.ec\.europa\.eu\/odr)/i
const point = /^e-?mail\s*:\s*(\S+)$/i
const editor = /§\s*18\s*Abs\.?\s*2\s*MStV\s*:\s*([^,;]+)(?:[,;](.*))?$/i
const email = z.email()

/** Structured reasons only. Do not copy contact data or document text to CI logs. */
export function legalReadiness(snapshot: LegalSnapshot = current) {
  const problems: string[] = []
  const addresses = new Set<string>()
  const supplements = routeLocales.map(
    (lang) => snapshot.supplements?.[lang] ?? legalSupplement(lang),
  )
  for (const [index, lang] of routeLocales.entries()) {
    const fail = (code: string) => problems.push(lang + '.' + code)
    if (snapshot.warnings[lang].trim()) fail('draft')
    const check = (part: string, lines: string[]) => {
      if (!lines.length || lines.some((line) => !line.trim())) fail(part + '.missing')
      if (lines.some((line) => placeholder.test(line))) fail(part + '.placeholder')
      if (lines.some((line) => platform.test(line))) fail(part + '.obsolete-link')
    }
    for (const part of ['cookies', 'reactions', 'ai', 'navigation'] as const)
      check(part, supplements[index][part])
    const nav = legalNav[lang]
    if (
      nav.length !== legalSlugs.length ||
      legalSlugs.some((slug) => !nav.some((item) => item.slug === slug))
    )
      fail('navigation.routes')
    for (const key of parts) {
      const doc = snapshot.docs[key][lang]
      const body = doc.sections.flatMap((section) => section.paragraphs)
      const headings = doc.sections.flatMap((section) =>
        section.heading === undefined ? [] : [section.heading],
      )
      check(key, [doc.title, ...headings, ...(body.length ? body : [''])])
      if (!z.iso.date().safeParse(doc.updated).success) fail(key + '.date')
    }
    const notice = snapshot.docs.legalNotice[lang]
    // The operator block is first in each of the three reviewed document layouts.
    const [name, street, place] = notice.sections.at(0)?.paragraphs ?? []
    if (
      !name?.trim() ||
      !street?.trim() ||
      !place?.trim() ||
      !/\d{4,5}/.test(place) ||
      [name, street, place].some((line) => placeholder.test(line))
    )
      fail('operator')
    const lines = notice.sections.flatMap((s) => s.paragraphs)
    const mail = lines.map((line) => point.exec(line.trim())?.[1]).find(Boolean)
    if (!mail || placeholder.test(mail) || !email.safeParse(mail).success) fail('contact')
    else addresses.add(mail.toLowerCase())
    const section = notice.sections.find((row) => row.paragraphs.some((line) => editor.test(line)))
    const paragraphs = section?.paragraphs ?? []
    const position = paragraphs.findIndex((line) => editor.test(line))
    const match = position < 0 ? null : editor.exec(paragraphs[position])
    const responsible = match?.[1]?.trim()
    // Accept the template's address reference or a separate line in the same section.
    const address = match?.[2]?.trim() || paragraphs[position + 1]?.trim()
    if (!responsible || placeholder.test(responsible)) fail('editor')
    else if (!address || placeholder.test(address)) fail('editor.address')
  }
  if (addresses.size > 1) problems.push('contact.mismatch')
  const revision = problems.length
    ? null
    : createHash('sha256')
        .update(JSON.stringify([snapshot.docs, legalNav, supplements, CONSENT_VERSION]))
        .digest('hex')
  return { problems, revision }
}

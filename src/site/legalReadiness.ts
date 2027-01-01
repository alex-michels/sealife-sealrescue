import { createHash } from 'node:crypto'
import { z } from 'zod'
import { routeLocales } from '../i18n/config'
import { draftNote, legalDocs, type LegalDocKey } from './legal'
import { consentLogNotice } from './consentLogNotice'
import { reactionStorage } from './reactionStorage'

export type LegalSnapshot = { docs: typeof legalDocs; warnings: typeof draftNote }
const current: LegalSnapshot = { docs: legalDocs, warnings: draftNote }
const parts: LegalDocKey[] = ['legalNotice', 'terms', 'privacy']
const placeholder =
  /\[[^\]]*\]|(?:^|\W)example\.(?:org|net|com)\b|\.invalid\b|\b(?:TODO|TBD|FIXME)\b/i
const platform = /(?:ec\.europa\.eu\/(?:consumers\/)?odr|webgate\.ec\.europa\.eu\/odr)/i
const point = /^e-?mail\s*:\s*(\S+)$/i
const editor = /§\s*18\s*Abs\.?\s*2\s*MStV\s*:\s*([^,;]+)/i
const email = z.email()

/** Structured reasons only. Do not copy contact data or document text to CI logs. */
export function legalReadiness(snapshot: LegalSnapshot = current) {
  const problems: string[] = []
  const addresses = new Set<string>()
  for (const lang of routeLocales) {
    const fail = (code: string) => problems.push(lang + '.' + code)
    if (snapshot.warnings[lang].trim()) fail('draft')
    for (const key of parts) {
      const doc = snapshot.docs[key][lang]
      const body = doc.sections.flatMap((section) => section.paragraphs)
      const text = [doc.title, ...doc.sections.map((s) => s.heading ?? ''), ...body].join('\n')
      if (!doc.title.trim() || !body.some((line) => line.trim())) fail(key + '.missing')
      if (placeholder.test(text)) fail(key + '.placeholder')
      if (platform.test(text)) fail(key + '.obsolete-link')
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
    const responsible = lines.map((line) => editor.exec(line)?.[1]?.trim()).find(Boolean)
    if (!responsible || placeholder.test(responsible)) fail('editor')
  }
  if (addresses.size > 1) problems.push('contact.mismatch')
  const revision = problems.length
    ? null
    : createHash('sha256')
        .update(JSON.stringify([snapshot.docs, reactionStorage, consentLogNotice]))
        .digest('hex')
  return { problems, revision }
}

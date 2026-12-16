import { z } from 'zod'

// Read the two Payload locales separately with fallback disabled. Never reinterpret
// the shared Russian source key as the original language of the article (CR-14).
const term = z.string().trim().min(1).max(320)
const rows = z
  .array(
    z.object({
      id: z.number().int().positive(),
      source: term,
      translation: term.nullish(),
      variants: z
        .array(z.object({ value: term }))
        .max(32)
        .nullish(),
      note: z.string().trim().max(2000).nullish(),
      doNotTranslate: z.boolean().nullish(),
      updatedAt: z.string().min(1).max(64).optional(),
      conservationAssessment: z.object({ assessedEntity: term.nullish() }).nullish(),
    }),
  )
  .min(1)
  .max(2000)
const protectedTerms = z.array(z.string().trim().min(1).max(512)).max(10_000)

type Option = { russian: string; variants: string[]; note: string; locked: boolean }
type Hint = { english: string; options: Option[] }
export type Memory = { hints: Hint[]; locked: string[] }

const fold = (text: string) => text.normalize().replace(/\s+/gu, ' ').toLowerCase()
const unique = (values: string[]) => [...new Set(values)].sort()

function invalid(): never {
  throw new Error('invalid_translation_memory')
}

function byId(input: readonly unknown[]) {
  const parsed = rows.safeParse(input)
  if (!parsed.success) invalid()
  const index = new Map(parsed.data.map((row) => [row.id, row]))
  if (index.size !== input.length) invalid()
  return index
}

/** JSON-safe and ordered independently of page boundaries for the review-time fingerprint. */
export function buildMemory(
  en: readonly unknown[],
  ru: readonly unknown[],
  names: readonly string[] = [],
): Memory {
  const left = byId(en)
  const right = byId(ru)
  const extras = protectedTerms.safeParse(names)
  if (!extras.success || extras.data.join('').length > 500_000 || left.size !== right.size)
    invalid()
  const locked = new Set(extras.data)
  const index = new Map<string, { english: string; options: Map<string, Option> }>()
  for (const id of [...left.keys()].sort((a, b) => a - b)) {
    const source = left.get(id)!
    const target = right.get(id)
    const keep = source.doNotTranslate ?? false
    const scientific = source.conservationAssessment?.assessedEntity
    if (
      !target ||
      source.source !== target.source ||
      source.updatedAt !== target.updatedAt ||
      keep !== (target.doNotTranslate ?? false) ||
      scientific !== target.conservationAssessment?.assessedEntity ||
      (!source.translation && !keep)
    )
      invalid()
    if (scientific) locked.add(scientific)
    const english = unique([
      source.translation ?? source.source,
      ...(source.variants ?? []).map(({ value }) => value),
    ])
    const variants = unique([
      target.translation ?? target.source,
      ...(target.variants ?? []).map(({ value }) => value),
    ]).filter((value) => value !== target.source)
    if (keep) for (const phrase of [...english, target.source, ...variants]) locked.add(phrase)
    const option: Option = {
      russian: target.source,
      variants,
      note: [...new Set([target.note, source.note].filter(Boolean))].join('\n'),
      locked: keep,
    }
    // Multiple Russian terms can share an English equivalent, notably haul-out (BIO-12).
    const signature = JSON.stringify(option)
    for (const phrase of english) {
      const key = fold(phrase)
      const hint = index.get(key) ?? { english: phrase, options: new Map<string, Option>() }
      hint.options.set(signature, option)
      index.set(key, hint)
    }
  }
  const hints = [...index.values()].map(({ english, options }) => ({
    english,
    options: [...options.values()],
  }))
  return { hints, locked: [...locked].sort() }
}

// Glossary entries are data, including any regexp metacharacters. Word boundaries
// must also work next to accented names and Cyrillic, where JS \b is insufficient.
function mentions(text: string, phrase: string) {
  const literal = phrase.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&')
  const word = '[\\p{L}\\p{M}\\p{N}_]'
  return text.matchAll(new RegExp('(?<!' + word + ')' + literal + '(?!' + word + ')', 'giu'))
}

/** Leftmost, longest match. Return all alternatives once, preserving the order of the text. */
export function hintsFor(text: string, memory: Memory): Hint[] {
  const input = fold(text)
  const matches: Array<{ start: number; end: number; hint: Hint }> = []
  for (const hint of memory.hints) {
    const phrase = fold(hint.english)
    if (!input.includes(phrase)) continue
    for (const match of mentions(input, phrase)) {
      matches.push({ start: match.index, end: match.index + match[0].length, hint })
    }
  }
  matches.sort((a, b) => a.start - b.start || b.end - a.end)
  const result = new Set<Hint>()
  let end = 0
  for (const match of matches) {
    if (match.start < end) continue
    end = match.end
    result.add(match.hint)
  }
  return [...result]
}

// The glossary assessment and species records cover full scientific names. Also
// catch pinniped binomials in text when a particular assessment is absent.
const taxa =
  /\b(?:Phocidae|Otariidae|Odobenidae|Pinnipedia|(?:Arctocephalus|Callorhinus|Cystophora|Erignathus|Eumetopias|Halichoerus|Histriophoca|Hydrurga|Leptonychotes|Lobodon|Mirounga|Monachus|Neomonachus|Neophoca|Odobenus|Ommatophoca|Otaria|Pagophilus|Phoca|Phocarctos|Pusa|Zalophus)(?: [a-z]{3,})?)\b/g
const contact =
  /(?:\b(?:https?:\/\/|www\.)|(?<![\w.+-])[\w.+-]*@|\b[\w-]{1,63}\.(?=[a-z]{2,}\b))[^\s<>"'«»]*/giu
const phone = /\+?\(?\d[\d(). \u00a0-]{4,32}\d/g
const number = /[+−-]?\p{Nd}+(?:[.,:/–-]\p{Nd}+)*%?/gu

function immutable(text: string, memory: Memory) {
  const lower = text.toLowerCase()
  const names: string[] = []
  for (const term of memory.locked) {
    if (!lower.includes(term.toLowerCase())) continue
    for (const hit of mentions(text, term)) names.push(hit[0])
  }
  return {
    names: names.sort(),
    taxa: text.match(taxa)?.sort(),
    contacts: text
      .match(contact)
      ?.map((value) => value.replace(/[.,!?;:)\]]+$/u, ''))
      .sort(),
    phones: text.match(phone)?.sort(),
    numbers: text.match(number),
  }
}

/** Inflected Russian terms require editorial judgment. Immutable values may never drift. */
export function checkSegment(en: string, ru: string, memory: Memory): void {
  if (JSON.stringify(immutable(en, memory)) !== JSON.stringify(immutable(ru, memory))) {
    throw new Error('translation_integrity')
  }
}

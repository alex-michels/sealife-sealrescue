import { z } from 'zod'
import type { Content } from '../payload-types'

export type Segment = { id: string; text: string }
type Translation = Pick<Content, 'title' | 'excerpt' | 'body'>

const maxSegments = 200
const maxNodes = 1000
const maxChars = 40_000
const invisible = /[\p{Cc}\p{Cs}\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff]/u
const placeholder = /[{}]|<[^>]*>|\[\[|\[(?:mask|placeholder|todo|translation)\]|%\d*\$?[sd]\b/iu
const plain = z
  .string()
  .max(8000)
  .refine((value) => !invisible.test(value) && !placeholder.test(value))
const segment = z.strictObject({
  id: z.string().min(1).max(100),
  text: plain.refine((value) => value.trim().length > 0),
})

function safeLink(value: string) {
  if (invisible.test(value) || /[\s\\]|%0[ad]/i.test(value)) return false
  if (value.startsWith('/') && !value.startsWith('//')) return true
  if (!/^https:\/\/[^/]/i.test(value) || !URL.canParse(value)) return false
  const url = new URL(value)
  return !url.username && !url.password && !url.port
}

// Validate one level at a time so depth and node limits apply before recursive parsing.
const version = z.literal(1)
const element = {
  version,
  direction: z.enum(['ltr', 'rtl']).nullable(),
  format: z.enum(['', 'left', 'right', 'start', 'end', 'center', 'justify']),
  indent: z.int().min(0).max(100),
  children: z.array(z.unknown()).max(maxNodes),
}
const body = z.strictObject({ root: z.strictObject({ type: z.literal('root'), ...element }) })
const block = z
  .strictObject({
    type: z.literal('paragraph'),
    ...element,
    textFormat: z.int().nonnegative().optional(),
    textStyle: z.literal('').optional(),
  })
  .partial({ direction: true, format: true, indent: true })
const node = z.discriminatedUnion('type', [
  block,
  z.strictObject({
    type: z.literal('heading'),
    ...element,
    tag: z.enum(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']),
  }),
  z.strictObject({ type: z.literal('quote'), ...element }),
  z.strictObject({
    type: z.literal('list'),
    ...element,
    tag: z.enum(['ol', 'ul']),
    listType: z.enum(['number', 'bullet', 'check']),
    start: z.int().nonnegative(),
  }),
  z.strictObject({
    type: z.literal('listitem'),
    ...element,
    value: z.int().nonnegative(),
    checked: z.boolean().optional(),
  }),
  z.strictObject({
    type: z.enum(['link', 'autolink']),
    ...element,
    version: z.int().min(1).max(3),
    id: z
      .string()
      .regex(/^[\w-]{1,128}$/)
      .optional(),
    fields: z.strictObject({
      linkType: z.literal('custom'),
      url: z.string().max(2048).refine(safeLink),
      newTab: z.boolean(),
      doc: z.null().optional(),
    }),
  }),
  z.strictObject({ type: z.literal('linebreak'), version }),
  z.strictObject({
    type: z.literal('text'),
    version,
    text: plain,
    format: z.int().nonnegative().optional(),
    detail: z.int().nonnegative().optional(),
    mode: z.literal('normal').optional(),
    style: z.literal('').optional(),
  }),
])

function project(en: unknown, replace: (entry: Segment) => string): Translation {
  const source = z
    .object({ title: plain, excerpt: plain.nullish(), body: body.nullish() })
    .parse(en)
  if (!source.title.trim()) throw new Error('missing_source_title')
  let count = 0
  let chars = 0
  let nodes = 0
  function translate(id: string, value: string) {
    const text = value.trim()
    if (!text) return value
    chars += value.length
    if (++count > maxSegments || chars > maxChars) throw new Error('translation_too_large')
    const replacement = replace({ id, text })
    // Whitespace around adjacent formatted runs belongs to the source layout.
    return value.replace(text, () => replacement)
  }
  function visit(input: unknown, id: string, depth: number, parent: string): z.infer<typeof node> {
    if (++nodes > maxNodes || depth > 16) throw new Error('translation_tree_too_large')
    const item = node.parse(input)
    const type = item.type
    if (parent === 'root' || (parent === 'listitem' && type === 'list')) {
      if (!['paragraph', 'heading', 'quote', 'list'].includes(type))
        throw new Error('invalid_block')
    } else if (parent === 'list') {
      if (type !== 'listitem') throw new Error('invalid_list')
    } else if (type !== 'text' && type !== 'linebreak') {
      if (!['link', 'autolink'].includes(type) || ['link', 'autolink'].includes(parent))
        throw new Error('invalid_inline')
    }
    if (item.type === 'text') item.text = translate(id, item.text)
    if ('children' in item)
      item.children = item.children.map((child, i) => visit(child, id + '.' + i, depth + 1, type))
    return item
  }
  const result: Translation = { title: translate('title', source.title) }
  if (source.excerpt?.trim()) result.excerpt = translate('excerpt', source.excerpt)
  if (source.body) {
    const before = count
    const { root } = source.body
    const children = root.children.map((child, i) => visit(child, 'body.' + i, 1, 'root'))
    if (count > before) result.body = { root: { ...root, children } }
  }
  return result
}

export function segmentsOf(en: unknown): Segment[] {
  const result: Segment[] = []
  project(en, (entry) => {
    result.push(entry)
    return entry.text
  })
  return result
}

export function applySegments(en: unknown, translated: readonly Segment[]): Translation {
  const entries = z.array(segment).min(1).max(maxSegments).parse(translated)
  const pending = new Map(entries.map(({ id, text }) => [id, text.trim()]))
  if (pending.size !== entries.length) throw new Error('duplicate_segment')
  let chars = 0
  const result = project(en, ({ id }) => {
    const text = pending.get(id)
    if (!text) throw new Error('missing_segment')
    chars += text.length
    if (chars > maxChars) throw new Error('translation_too_large')
    pending.delete(id)
    return text
  })
  if (pending.size) throw new Error('unexpected_segment')
  return result
}

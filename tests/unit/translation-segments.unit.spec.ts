import { describe, expect, it } from 'vitest'
import { applySegments, segmentsOf } from '@/agents/translationSegments'
import { rich } from '@/content/rich'
import { contentSeed } from '@/seed/m1SeedData'

const element = { format: '', direction: 'ltr', indent: 0, version: 1 }
const text = (value: string) => ({ type: 'text', text: value, version: 1 })
const fields = { linkType: 'custom', url: 'https://example.org/rescue', newTab: true }
const link = { ...element, type: 'link', version: 3, id: 'key-1', fields, children: [text('help')] }
const paragraph = (...children: unknown[]) => ({ ...element, type: 'paragraph', children })
const content = (...children: unknown[]) => ({
  title: 'Title',
  body: { root: { ...element, type: 'root', children } },
})
const source = { title: 'Title', excerpt: 'Intro', body: rich(['First', 'Second']) }
const ru = [
  { id: 'title', text: 'Заголовок' },
  { id: 'excerpt', text: 'Анонс' },
  { id: 'body.0.0', text: 'Первый' },
  { id: 'body.1.0', text: 'Второй' },
]

describe('M3-T02 · translation text projection', () => {
  it('round-trips the actual editorial seed without exposing other fields', () => {
    for (const item of contentSeed) {
      const localized = {
        title: item.title.en,
        ...(item.excerpt && { excerpt: item.excerpt.en }),
        ...(item.body && { body: rich(item.body.en) }),
      }
      const record = { ...localized, slug: 'private', provenance: { reviewedBy: 'private' } }
      const segments = segmentsOf(record)
      expect(JSON.stringify(segments)).not.toContain('private')
      expect(applySegments(record, segments)).toEqual(localized)
    }
  })

  it('assembles by stable path regardless of order and never mutates the source', () => {
    const snapshot = structuredClone(source)
    expect(applySegments(source, [...ru].reverse())).toEqual({
      title: 'Заголовок',
      excerpt: 'Анонс',
      body: rich(['Первый', 'Второй']),
    })
    expect(source).toEqual(snapshot)
    expect(segmentsOf(source).map(({ id }) => id)).toEqual(ru.map(({ id }) => id))
  })

  it('preserves formatting, spaces and href without giving link metadata to the model', () => {
    const bold = { ...text('Get '), format: 1 }
    const blank = text(' ')
    const br = { type: 'linebreak', version: 1 }
    const en = content(paragraph(bold, blank, link, br))
    expect(segmentsOf(en)).toEqual([
      { id: 'title', text: 'Title' },
      { id: 'body.0.0', text: 'Get' },
      { id: 'body.0.2.0', text: 'help' },
    ])
    const result = applySegments(en, [
      ru[0],
      { id: 'body.0.0', text: 'Получите' },
      { id: 'body.0.2.0', text: 'помощь' },
    ])
    expect(result.body).toEqual(
      content(
        paragraph(
          { ...bold, text: 'Получите ' },
          blank,
          { ...link, children: [text('помощь')] },
          br,
        ),
      ).body,
    )
    expect(en.body.root.children[0]).toEqual(paragraph(bold, blank, link, br))
  })

  it('preserves headings, lists, quotes and root-relative links', () => {
    const localLink = { ...link, fields: { ...fields, url: '/en/news' } }
    const doc = content(
      { ...element, type: 'heading', tag: 'h2', children: [text('A')] },
      { ...element, type: 'quote', children: [text('B')] },
      {
        ...element,
        type: 'list',
        listType: 'bullet',
        tag: 'ul',
        start: 1,
        children: [{ ...element, type: 'listitem', value: 1, children: [localLink] }],
      },
    )
    expect(applySegments(doc, segmentsOf(doc))).toEqual(doc)
  })

  it('omits empty optional fields without inventing target text', () => {
    const doc = { title: 'Only', excerpt: '  ', body: rich(['']) }
    expect(segmentsOf(doc)).toEqual([{ id: 'title', text: 'Only' }])
    expect(applySegments(doc, [ru[0]])).toEqual({ title: 'Заголовок' })
  })
})

describe('M3-T02 · malformed translations are refused', () => {
  it('requires an exact one-to-one mapping with no additional fields', () => {
    expect(() => applySegments(source, ru.slice(1))).toThrow('missing_segment')
    expect(() => applySegments(source, [...ru, ru[0]])).toThrow('duplicate_segment')
    expect(() => applySegments(source, [...ru, { id: 'slug', text: 'test' }])).toThrow(
      'unexpected_segment',
    )
    const injected = { ...ru[0], href: 'https://example.org' }
    expect(() => applySegments({ title: 'Title' }, [injected])).toThrow()
    expect(() => segmentsOf({ title: '   ' })).toThrow()
    expect(() => segmentsOf({ body: rich(['Body']) })).toThrow()
  })

  it.each([
    '',
    ' ',
    '\u202e',
    'X\u0000Y',
    'Текст\nтекст',
    '{{title}}',
    '[MASK]',
    '<a href="x">',
    'X'.repeat(8001),
  ])('rejects empty, unsafe or oversized text %#', (value) => {
    expect(() => applySegments({ title: 'Title' }, [{ id: 'title', text: value }])).toThrow()
  })

  it.each(['upload', 'block', 'relationship', 'embed', 'iframe', 'html'])(
    'rejects %s nodes',
    (type) => {
      expect(() => segmentsOf(content(paragraph({ type, version: 1 })))).toThrow()
    },
  )

  it('rejects untrusted metadata, embedded documents, style and malformed nesting', () => {
    for (const child of [
      { ...link, fields: { ...fields, doc: { value: 1 } } },
      { ...link, fields: { ...fields, onClick: 'abc' } },
      { ...link, href: 'https://example.org' },
      { ...link, children: [link] },
      { ...text('Intro'), style: 'background:red' },
      paragraph(text('Intro')),
    ])
      expect(() => segmentsOf(content(paragraph(child)))).toThrow()
    expect(() => segmentsOf(content(text('No paragraph')))).toThrow()
  })

  it.each([
    'javascript:alert(1)',
    '//example.org',
    '/\\example.org',
    'data:text/html,hi',
    'https://user:pass@example.org',
    'https://example.org:8080',
    'http://example.org',
    '/a%0db',
  ])('rejects unsafe link %#', (url) => {
    expect(() => segmentsOf(content(paragraph({ ...link, fields: { ...fields, url } })))).toThrow()
  })

  it('limits tree depth, segment count and total text length in both directions', () => {
    let child: unknown = text('End')
    for (let i = 0; i < 10; i++)
      child = {
        ...element,
        type: 'list',
        listType: 'bullet',
        tag: 'ul',
        start: 1,
        children: [{ ...element, type: 'listitem', value: 1, children: [child] }],
      }
    expect(() => segmentsOf(content(child))).toThrow('translation_tree_too_large')
    expect(() => segmentsOf({ title: 'Title', body: rich(Array(200).fill('X')) })).toThrow(
      'translation_too_large',
    )
    expect(() =>
      segmentsOf({ title: 'Title', body: rich(Array(5).fill('A'.repeat(8000))) }),
    ).toThrow('translation_too_large')
    const doc = { title: 'Title', body: rich(Array(5).fill('Short')) }
    const large = segmentsOf(doc).map(({ id }) => ({ id, text: 'Я'.repeat(8000) }))
    expect(() => applySegments(doc, large)).toThrow('translation_too_large')
  })
})

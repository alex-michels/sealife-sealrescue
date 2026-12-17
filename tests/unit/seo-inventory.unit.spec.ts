import { describe, expect, it } from 'vitest'
import { AgentError } from '@/agents/cmsClient'
import { publishedPages } from '@/agents/seoInventory'

function row(id: number) {
  return { id, slug: `seal-${id}`, _status: 'published' }
}

function article(id: number) {
  return { ...row(id), title: { en: 'Seal' }, type: 'article' }
}

function response(docs: unknown[], page = 1, totalDocs = docs.length) {
  const totalPages = Math.ceil(totalDocs / 100)
  return {
    docs,
    page,
    limit: 100,
    totalDocs,
    totalPages,
    hasNextPage: page < totalPages,
    nextPage: page < totalPages ? page + 1 : null,
  }
}

describe('M3-T03 published SEO inventory', () => {
  it('uses the language gate for all detail routes except emergency contacts', async () => {
    const docs: Record<string, unknown[]> = {
      content: [
        article(1),
        { ...article(2), type: 'news', title: { en: 'News', ru: 'Новости' } },
        { ...article(3), type: 'page', title: { ru: 'О нас', en: null } },
        { ...article(4), type: 'meme', title: { en: 'Meme', ru: '' } },
        { ...article(5), title: { ru: null, en: '' } },
      ],
      species: [{ ...row(1), name: { ru: 'Нерпа' } }],
      games: [{ ...row(1), slug: 'game_A', title: { en: 'Game' } }],
      quizzes: [{ ...row(1), title: { ru: 'Вопросы' } }],
      'rescue-centers': [row(1)],
    }
    const fields: Record<string, string[]> = {
      content: ['type', 'title'],
      species: ['name'],
      games: ['title'],
      quizzes: ['title'],
      'rescue-centers': [],
    }
    const calls: string[] = []
    const pages = await publishedPages({
      async request(path) {
        calls.push(path)
        const collection = path.split('?')[0].slice('/api/'.length)
        return response(docs[collection])
      },
    })
    expect(calls).toHaveLength(5)
    for (const path of calls) {
      const { pathname, searchParams } = new URL(path, 'https://cms.test')
      const collection = pathname.slice('/api/'.length)
      const select = ['id', 'slug', '_status', ...fields[collection]]
      expect(Object.fromEntries(searchParams)).toEqual({
        locale: 'all',
        'fallback-locale': 'none',
        'where[_status][equals]': 'published',
        draft: 'false',
        sort: 'id',
        limit: '100',
        page: '1',
        depth: '0',
        ...Object.fromEntries(select.map((field) => [`select[${field}]`, 'true'])),
      })
    }
    expect(pages).toEqual([
      { site: 'sealife', path: '/seal-1', locales: ['en'], schema: 'Article' },
      { site: 'sealife', path: '/seal-2', locales: ['ru', 'en'], schema: 'NewsArticle' },
      { site: 'sealife', path: '/seal-3', locales: ['ru'], schema: 'Article' },
      { site: 'sealife', path: '/seal-4', locales: ['en'], schema: 'Article' },
      { site: 'sealife', path: '/species/seal-1', locales: ['ru'] },
      { site: 'sealife', path: '/games/game_A', locales: ['en'] },
      { site: 'sealife', path: '/quizzes/seal-1', locales: ['ru'] },
      { site: 'sealrescue', path: '/rescue-centers/seal-1', locales: ['ru', 'en'] },
    ])
  })

  const first = Array.from({ length: 100 }, (_, i) => article(i + 1))
  it('reads past a full page and accepts both forms of empty Postgres results', async () => {
    const pages = await publishedPages({
      async request(path) {
        const { pathname, searchParams } = new URL(path, 'https://cms.test')
        if (pathname === '/api/content') {
          return searchParams.get('page') === '1'
            ? response(first, 1, 101)
            : response([article(101)], 2, 101)
        }
        return { ...response([]), totalPages: pathname === '/api/games' ? 1 : 0 }
      },
    })
    expect(pages).toHaveLength(101)
    expect(pages.at(-1)?.path).toBe('/seal-101')
  })

  it.each(['', '..', 'a/b', 'a%2fb', '//host', 'a?b', 'a#b', 'a\\b', 'a'.repeat(430)])(
    'rejects unsafe or overlong slug %s',
    async (slug) => {
      const request = async () => response([{ ...article(1), slug }])
      await expect(publishedPages({ request })).rejects.toBeInstanceOf(AgentError)
    },
  )

  it('also applies the public directory slug rule', async () => {
    const request = async (path: string) =>
      response(path.startsWith('/api/rescue-centers?') ? [{ ...row(1), slug: 'A_B' }] : [])
    await expect(publishedPages({ request })).rejects.toThrow('seo_inventory_invalid_path')
  })

  it.each([
    response([row(1)]),
    response([{ ...article(1), type: 'other' }]),
    response([{ ...article(1), _status: 'draft' }]),
    response([{ ...article(1), title: 'fallback' }]),
    response([{ ...article(1), title: { de: 'Robbe' } }]),
    response([article(1)], 1, 2),
    { ...response(first, 1, 101), hasNextPage: false },
    { ...response(first, 1, 101), nextPage: 1 },
    { ...response([]), totalPages: 2 },
    { ...response([]), limit: 10 },
  ])('refuses partial or unexpected payloads (case %#)', async (result) => {
    const request = async () => result
    await expect(publishedPages({ request })).rejects.toBeInstanceOf(AgentError)
  })

  it.each([
    response(first, 1, 101),
    response([article(100)], 2, 101),
    response([{ ...article(101), slug: 'seal-1' }], 2, 101),
    response([article(101), article(102)], 2, 102),
  ])('rejects repeated or shifting second pages (case %#)', async (second) => {
    let calls = 0
    const request = async () => (++calls === 1 ? response(first, 1, 101) : second)
    await expect(publishedPages({ request })).rejects.toThrow('seo_inventory_incomplete')
    expect(calls).toBe(2)
  })

  it('enforces a shared cap before loading the remainder of an oversized collection', async () => {
    let calls = 0
    const request = async () => (++calls === 1 ? response([article(1)]) : response(first, 1, 2_000))
    await expect(publishedPages({ request })).rejects.toThrow('seo_inventory_limit')
    expect(calls).toBe(2)
  })

  it('keeps transport details out of failures', async () => {
    const request = async () => {
      throw new Error('private response body')
    }
    await expect(publishedPages({ request })).rejects.toThrow(/^seo_inventory_request_failed$/)
  })
})

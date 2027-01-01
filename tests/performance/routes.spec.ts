import { randomUUID } from 'node:crypto'
import { test } from '@playwright/test'
import { launch, type Browser as Chrome } from 'puppeteer-core'
import { getPayload, type Payload } from 'payload'
import config from '../../src/payload.config'
import { auditRoute } from './measure'
import { requireTestDatabase } from './database'

const slug = 'qa36-' + randomUUID()
const titles = { en: 'Notes from a test coast', ru: 'Заметки с тестового берега' }
const name = 'Test rescue center'
const body = (text: string) => ({
  root: {
    type: 'root',
    version: 1,
    format: '' as const,
    indent: 0,
    direction: 'ltr' as const,
    children: [{ type: 'paragraph', version: 1, children: [{ type: 'text', version: 1, text }] }],
  },
})

let chrome: Chrome | undefined
let payload: Payload | undefined
let articleId: number | undefined
let centerId: number | undefined

test.beforeAll(async () => {
  requireTestDatabase(process.env.DATABASE_URI, process.env.DATABASE_URI_TEST)
  payload = await getPayload({ config })
  const article = await payload.create({
    collection: 'content',
    locale: 'en',
    data: {
      type: 'article',
      slug,
      title: titles.en,
      excerpt: 'A sample article for the local performance run.',
      body: body('A quiet morning by the water. '.repeat(24)),
      _status: 'published',
    },
  })
  articleId = article.id
  await payload.update({
    collection: 'content',
    id: article.id,
    locale: 'ru',
    data: {
      title: titles.ru,
      excerpt: 'Статья для локальной проверки скорости.',
      body: body('Тихое утро у воды. '.repeat(24)),
      _status: 'published',
    },
  })
  const center = await payload.create({
    collection: 'rescue-centers',
    locale: 'en',
    data: {
      slug,
      name,
      country: 'GB',
      status: 'needs_check',
      description: body('Fictional test data.'),
      _status: 'published',
    },
  })
  centerId = center.id
  await payload.update({
    collection: 'rescue-centers',
    id: center.id,
    locale: 'ru',
    data: { description: body('Вымышленные тестовые данные.'), _status: 'published' },
  })
  chrome = await launch({ channel: 'chrome', headless: true, pipe: true })
})

test.afterAll(async () => {
  try {
    await chrome?.close()
  } finally {
    try {
      if (payload && articleId !== undefined)
        await payload.delete({ collection: 'content', id: articleId })
    } finally {
      if (payload && centerId !== undefined)
        await payload.delete({ collection: 'rescue-centers', id: centerId })
    }
  }
})

for (const site of ['sealife', 'sealrescue'] as const) {
  for (const lang of ['en', 'ru'] as const) {
    for (const view of ['home', 'detail'] as const) {
      test(`QA-36 ${site} ${lang} ${view}`, async ({ browser }) => {
        if (!chrome) throw new Error('Lighthouse browser is missing')
        const rescue = site === 'sealrescue'
        const detail = view === 'detail'
        const suffix = rescue ? '/rescue-centers/' + slug : '/' + slug
        await auditRoute(browser, chrome, {
          site,
          lang,
          path: '/' + lang + (detail ? suffix : ''),
          title: detail ? (rescue ? name : titles[lang]) : undefined,
        })
      })
    }
  }
}

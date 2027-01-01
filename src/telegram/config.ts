import { createHash } from 'node:crypto'
import { z } from 'zod'
import type { Locale } from '../i18n/config'
import { legalDocs } from '../site/legal'
import { legalReadiness } from '../site/legalReadiness'
import { both, contentRevision, questName, questDescription } from './coast'

export const termsNotice = both(
  'For adults only. I agree to the terms and the processing needed for this purchase.',
  'Только для совершеннолетних. Я принимаю условия и обработку данных, необходимую для покупки.',
)
export const immediateNotice = both(
  'I expressly request immediate access before the withdrawal period ends. I understand that I lose my right of withdrawal when delivery starts with my consent.',
  'Прошу начать предоставление цифрового контента сразу, до окончания срока отказа от договора. Я понимаю, что с началом предоставления с моего согласия я утрачиваю право на отказ.',
)
const classroom = {
  title: both('Who left the trail?', 'Чей это след?'),
  description: both(
    'An English and Russian classroom kit. Six A4 pages in each PDF, eight clue cards, a worksheet and teacher notes. Plain text included. Use /en or /ru to switch versions.',
    'Учебный комплект на двух языках. В каждом PDF шесть страниц А4, восемь карточек, рабочий лист и материалы учителю. Есть текстовая версия. Для выбора языка используйте /en или /ru.',
  ),
}
export const revision = createHash('sha256')
  .update(JSON.stringify([contentRevision, termsNotice, immediateNotice, classroom]))
  .digest('hex')

const review = z.strictObject({
  bot: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{1,28}bot$/i),
  legalRevision: z.string().regex(/^[a-f0-9]{64}$/),
  contentRevision: z.string().regex(/^[a-f0-9]{64}$/),
  checkedOn: z.iso.date(),
  validThrough: z.iso.date(),
  operatorApproved: z.literal(true),
  contentReviewed: z.literal(true),
  dataProcessingApproved: z.literal(true),
  support: z
    .strictObject({
      channel: z.string().regex(/^[A-Za-z][a-zA-Z0-9_]{4,31}$/),
      post: z.int().positive(),
      starReactionsVerified: z.literal(true),
    })
    .optional(),
  sales: z
    .strictObject({
      termsReviewed: z.literal(true),
      withdrawalReviewed: z.literal(true),
      taxesReviewed: z.literal(true),
      disputesStaffed: z.literal(true),
      deliveryTested: z.literal(true),
      questStars: z.int().min(1).max(10000).optional(),
      classroom: z
        .strictObject({
          stars: z.int().min(1).max(10000),
          revision: z.string().regex(/^[0-9a-f]{64}$/),
          rightsReviewed: z.literal(true),
          filesReviewed: z.literal(true),
        })
        .optional(),
    })
    .refine((info) => !!info.questStars || !!info.classroom)
    .optional(),
})
export type Launch = z.infer<typeof review>
export const products = {
  classroom,
  quest: { title: questName, description: questDescription },
}
export type Product = keyof typeof products
export function edition(launch: Launch, sku: Product) {
  return sku === 'classroom' ? launch.sales?.classroom?.revision : launch.contentRevision
}
export function price(launch: Launch, sku: Product) {
  if (sku === 'quest') return launch.sales?.questStars
  if (sku === 'classroom') return launch.sales?.classroom?.stars
}

export function readLaunch(
  raw: string | undefined,
  legal = legalReadiness().revision,
  today = new Date().toISOString().slice(0, 10),
): Launch | null {
  try {
    if (!raw || raw.length > 8192 || !legal) return null
    const info = review.parse(JSON.parse(raw))
    if (
      info.legalRevision !== legal ||
      info.contentRevision !== revision ||
      info.checkedOn > today ||
      info.validThrough < today ||
      Date.parse(info.validThrough) - Date.parse(info.checkedOn) > 90 * 86400000
    )
      return null
    return info
  } catch {
    return null
  }
}
export function notices(lang: Locale) {
  return ['terms', 'privacy', 'legal-notice']
    .map((path) => 'https://sealife.info/' + lang + '/' + path)
    .join('\n')
}

// Send a copy of the exact reviewed contract before opening digital access.
export function contract(
  launch: Launch,
  sku: Product,
  lang: Locale,
  amount: number,
  reference: string,
  date: string,
) {
  const docs = [legalDocs.legalNotice[lang], legalDocs.terms[lang], legalDocs.privacy[lang]]
  const details = docs.flatMap((doc) => [
    doc.title,
    doc.updated,
    ...doc.sections.flatMap((section) => [section.heading ?? '', ...section.paragraphs]),
  ])
  return [
    'SeaLife.Info · ' + reference,
    date,
    products[sku].title[lang],
    products[sku].description[lang],
    String(amount) + ' XTR',
    termsNotice[lang],
    immediateNotice[lang],
    '/paysupport',
    launch.legalRevision,
    launch.contentRevision,
    ...(sku === 'classroom' ? [edition(launch, sku)] : []),
    ...details,
  ].join('\n\n')
}

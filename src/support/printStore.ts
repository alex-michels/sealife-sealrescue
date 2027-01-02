import { z } from 'zod'
import { legalReadiness } from '../site/legalReadiness'
import publicReview from './print-store.json'

export const printPath = '/shop/tide-window'
export const artRevision = '5000ae801ff4604af3fb8bedeb731d00ad447cd9a137a54bf335859a2d754071'

const store = z.strictObject({
  seller: z
    .string()
    .trim()
    .min(2)
    .max(90)
    .regex(/^[\p{L}\d][\p{L}\p{M}\d &'.()-]+$/u),
  shop: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/)
    .refine(
      (id) =>
        !id.startsWith('xn--') &&
        ![
          'www',
          'api',
          'admin',
          'support',
          'help',
          'checkout',
          'login',
          'mail',
          'app',
          'static',
        ].includes(id),
    ),
  item: z.literal('tide-window-tote'),
  artwork: z.literal(artRevision),
  legalRevision: z.string().regex(/^[a-f0-9]{64}$/),
  checkedOn: z.iso.date(),
  validThrough: z.iso.date(),
  sellerVerified: z.literal(true),
  standaloneSeller: z.literal(true),
  listingVerified: z.literal(true),
  sampleApproved: z.literal(true),
  termsAndReturnsReviewed: z.literal(true),
  productSafetyReviewed: z.literal(true),
  privacyReviewed: z.literal(true),
  noCustomerDataShared: z.literal(true),
  rightsApproved: z.literal(true),
  operatorApproved: z.literal(true),
})

export function reviewedShop(
  value: unknown,
  legal = legalReadiness().revision,
  today = new Date().toISOString().slice(0, 10),
) {
  if (!legal || !value) return null
  const parsed = store.safeParse(value)
  if (!parsed.success) return null
  const info = parsed.data
  if (
    info.legalRevision !== legal ||
    info.checkedOn > today ||
    info.validThrough < today ||
    Date.parse(info.validThrough) - Date.parse(info.checkedOn) > 30 * 86400000
  )
    return null
  return {
    seller: info.seller,
    href: 'https://' + info.shop + '.printify.me/',
    checkedOn: info.checkedOn,
  }
}

export function printStore() {
  return publicReview ? reviewedShop(publicReview) : null
}

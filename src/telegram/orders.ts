import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto'
import { z } from 'zod'
import { userId, chargeId } from './api'
import type { Client } from 'pg'
import type { Locale } from '../i18n/config'
import { contract, price, edition, type Launch, type Product } from './config'

export type Buyer = { user: number }
export type Payment = Buyer & { ref: string; stars: number; charge: string }
export type Offer = { ref: string; lang: Locale; product: Product; stars: number }
export type Access = Offer & { delivered: boolean; edition: string }

export function orderSecrets(raw: string) {
  const key = Buffer.from(raw, 'base64url')
  if (key.length !== 32 || key.toString('base64url') !== raw) throw Error('Missing ledger secret')
  const index = Buffer.from(hkdfSync('sha256', key, 'sealife-stores', 'bot-index-v1', 32))
  const vault = Buffer.from(hkdfSync('sha256', key, 'sealife-stores', 'bot-receipts-v1', 32))
  return {
    lookup: (domain: string, value: string | number) =>
      createHmac('sha256', index)
        .update(domain + ':' + value)
        .digest('hex'),
    seal(ref: string, value: string) {
      const iv = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', vault, iv)
      cipher.setAAD(Buffer.from(ref))
      const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
      return Buffer.concat([iv, cipher.getAuthTag(), data])
    },
    open(ref: string, value: Buffer) {
      const cipher = createDecipheriv('aes-256-gcm', vault, value.subarray(0, 12))
      cipher.setAAD(Buffer.from(ref))
      cipher.setAuthTag(value.subarray(12, 28))
      return Buffer.concat([cipher.update(value.subarray(28)), cipher.final()]).toString('utf8')
    },
  }
}

type Row = Offer & { legal: string; edition: string }
export function orders(client: Client, key: string) {
  const secret = orderSecrets(key)
  const buyer = (user: number) => secret.lookup('buyer', user)
  const matching = (row: Row | undefined, launch: Launch) =>
    row &&
    row.legal === launch.legalRevision &&
    row.edition === edition(launch, row.product) &&
    row.stars === price(launch, row.product)
  const read = async (user: number, ref: string) =>
    (
      await client.query<Row>(
        `SELECT ref,product,lang,stars,legal,edition FROM sealife_bot.orders
           WHERE ref=$1 AND buyer=$2 AND created_at>=now()-interval '15 minutes'
           AND paid_at IS NULL AND voided_at IS NULL`,
        [ref, buyer(user)],
      )
    ).rows[0]
  return {
    async access(user: number, product: Product): Promise<Access | undefined> {
      return (
        await client.query<Access>(
          `SELECT ref,product,lang,stars,edition, (delivered_at IS NOT NULL) AS delivered
           FROM sealife_bot.orders WHERE buyer=$1 AND product=$2 AND paid_at IS NOT NULL
           AND refunded_at IS NULL`,
          [buyer(user), product],
        )
      ).rows[0]
    },
    async offer(
      user: number,
      lang: Locale,
      product: Product,
      launch: Launch,
    ): Promise<Offer | undefined> {
      const stars = price(launch, product)
      if (!stars) return
      const ref = randomBytes(16).toString('hex')
      return (
        await client.query<Offer>(
          `INSERT INTO sealife_bot.orders (ref,buyer,product,lang,stars,legal,edition)
        SELECT $1,$2,$3,$4,$5,$6,$7
        WHERE NOT EXISTS (SELECT 1 FROM sealife_bot.orders WHERE buyer=$2 AND product=$3
          AND checkout IS NOT NULL AND refunded_at IS NULL AND voided_at IS NULL)
        AND (SELECT count(*) FROM sealife_bot.orders WHERE buyer=$2 AND created_at>now()-interval '1 hour')<10
        RETURNING ref,product,lang,stars`,
          [ref, buyer(user), product, lang, stars, launch.legalRevision, edition(launch, product)],
        )
      ).rows[0]
    },
    async terms(user: number, ref: string, launch: Launch, lang: Locale) {
      const row = await read(user, ref)
      if (!matching(row, launch) || row.lang !== lang) return
      return (
        await client.query<Offer>(
          `UPDATE sealife_bot.orders SET terms_at=coalesce(terms_at,now())
        WHERE ref=$1 AND buyer=$2 AND checkout IS NULL AND voided_at IS NULL
        RETURNING ref,product,lang,stars`,
          [ref, buyer(user)],
        )
      ).rows[0]
    },
    async consent(user: number, ref: string, launch: Launch, lang: Locale) {
      const row = await read(user, ref)
      if (!matching(row, launch) || row.lang !== lang) return
      const text = contract(launch, row.product, row.lang, row.stars, ref, new Date().toISOString())
      const sealed = secret.seal('agreement:' + ref, text)
      return (
        await client.query<Offer>(
          `UPDATE sealife_bot.orders SET consent_at=coalesce(consent_at,now()),agreement=coalesce(agreement,$3)
        WHERE ref=$1 AND buyer=$2 AND terms_at IS NOT NULL AND checkout IS NULL AND voided_at IS NULL
        RETURNING ref,product,lang,stars`,
          [ref, buyer(user), sealed],
        )
      ).rows[0]
    },
    async checkout(user: number, ref: string, stars: number, id: string, launch: Launch) {
      const row = await read(user, ref)
      if (!matching(row, launch) || row.stars !== stars) return false
      // Only one approved attempt per customer and product until paid, refunded or reconciled.
      const res = await client.query(
        `UPDATE sealife_bot.orders o SET checkout=$3,checkout_at=coalesce(checkout_at,now())
        WHERE ref=$1 AND buyer=$2 AND consent_at IS NOT NULL AND (checkout IS NULL OR checkout=$3)
        AND voided_at IS NULL AND paid_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM sealife_bot.orders other WHERE other.buyer=o.buyer
          AND other.product=o.product AND other.ref<>o.ref AND other.checkout IS NOT NULL
          AND other.refunded_at IS NULL AND other.voided_at IS NULL)`,
        [ref, buyer(user), secret.lookup('query', id)],
      )
      return res.rowCount === 1
    },
    // Record a settled charge even when the offer or launch approval has expired in transit.
    async settle({ ref, user, stars, charge }: Payment) {
      const receipt = secret.seal('receipt:' + ref, JSON.stringify({ user, charge }))
      return (
        await client.query<Access & { revoked: boolean }>(
          `UPDATE sealife_bot.orders
        SET payment=$4,paid_at=coalesce(paid_at,now()),receipt=coalesce(receipt,$5)
        WHERE ref=$1 AND buyer=$2 AND stars=$3 AND checkout IS NOT NULL
        AND (payment IS NULL OR payment=$4) AND voided_at IS NULL
        RETURNING ref,product,lang,stars,edition,(delivered_at IS NOT NULL) AS delivered, (refunded_at IS NOT NULL) AS revoked`,
          [ref, buyer(user), stars, secret.lookup('charge', charge), receipt],
        )
      ).rows[0]
    },
    async agreement(user: number, ref: string) {
      const row = (
        await client.query<{ agreement: Buffer; paid_at: Date; lang: Locale }>(
          `SELECT agreement,paid_at,lang FROM sealife_bot.orders
        WHERE ref=$1 AND buyer=$2 AND paid_at IS NOT NULL AND refunded_at IS NULL`,
          [ref, buyer(user)],
        )
      ).rows[0]
      if (!row) throw Error('Missing contract')
      return (
        (row.lang === 'ru' ? 'Оплачено · ' : 'Payment received · ') +
        row.paid_at.toISOString() +
        '\n\n' +
        secret.open('agreement:' + ref, row.agreement)
      )
    },
    async delivered(user: number, ref: string) {
      const result = await client.query(
        `UPDATE sealife_bot.orders SET delivered_at=coalesce(delivered_at,now())
        WHERE ref=$1 AND buyer=$2 AND paid_at IS NOT NULL AND refunded_at IS NULL`,
        [ref, buyer(user)],
      )
      if (result.rowCount !== 1) throw Error('Delivery requires review')
    },
    async refundDetails(ref: string) {
      const row = (
        await client.query<{ buyer: string; payment: string; stars: number; receipt: Buffer }>(
          `SELECT buyer,payment,stars,receipt FROM sealife_bot.orders
         WHERE ref=$1 AND paid_at IS NOT NULL AND refunded_at IS NULL`,
          [ref],
        )
      ).rows[0]
      if (!row) return
      const data = z
        .strictObject({ user: userId, charge: chargeId })
        .parse(JSON.parse(secret.open('receipt:' + ref, row.receipt)))
      if (buyer(data.user) !== row.buyer || secret.lookup('charge', data.charge) !== row.payment)
        throw Error('Review receipt')
      return { ...data, stars: row.stars }
    },
    async refunded(ref: string, amount: number, charge: string) {
      const result = await client.query(
        `UPDATE sealife_bot.orders SET refunded_at=coalesce(refunded_at,now())
        WHERE ref=$1 AND stars=$2 AND payment=$3 AND paid_at IS NOT NULL`,
        [ref, amount, secret.lookup('charge', charge)],
      )
      if (result.rowCount !== 1) throw Error('Reconcile refund')
    },
  }
}
export type OrderBook = ReturnType<typeof orders>

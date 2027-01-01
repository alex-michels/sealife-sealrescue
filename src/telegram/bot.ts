import { z } from 'zod'
import type { Locale } from '../i18n/config'
import { type BotAPI, userId, starsAmount, orderId, chargeId } from './api'
import { availableSales } from './classroom'
import { privateChat } from './chat'
import type { Launch } from './config'
import type { OrderBook } from './orders'

const id = z.string().min(1).max(256)
const sender = z.object({
  id: userId,
  is_bot: z.literal(false),
  language_code: z.string().optional(),
})
const chat = z.object({ type: z.literal('private'), id: userId })
const notice = z.object({
  currency: z.literal('XTR'),
  total_amount: starsAmount,
  invoice_payload: orderId,
})
const charge = notice.extend({ telegram_payment_charge_id: chargeId })
const preflight = notice.extend({ id, from: sender })
const message = z.object({ chat, from: sender, text: z.string().max(64).optional() })
const callback = z.object({
  id,
  from: sender,
  message: z.object({ chat }),
  data: z.string().max(64),
})
const locale = (code?: string): Locale => (/^ru(?:-|$)/i.test(code ?? '') ? 'ru' : 'en')

async function preCheckout(value: unknown, api: BotAPI, book: OrderBook, launch: Launch | null) {
  const key = z.object({ id }).safeParse(value)
  if (!key.success) return
  const p = preflight.safeParse(value)
  let allowed = false
  if (p.success && launch) {
    const q = p.data
    try {
      allowed = await book.checkout(q.from.id, q.invoice_payload, q.total_amount, q.id, launch)
    } catch {
      allowed = false
    }
  }
  const problem =
    locale(p.data?.from.language_code) === 'ru'
      ? 'Счёт устарел или доступ уже открыт. Снова откройте покупку через меню либо используйте /paysupport.'
      : 'The invoice expired or your purchase is already available. Return to the menu or use /paysupport.'
  await api.call('answerPreCheckoutQuery', {
    pre_checkout_query_id: key.data.id,
    ok: allowed,
    ...(allowed ? {} : { error_message: problem }),
  })
}

export async function handleUpdate(
  input: unknown,
  api: BotAPI,
  book: OrderBook,
  approved: Launch | null,
) {
  const launch = availableSales(approved, api.classroom)
  const shape = z
    .object({
      pre_checkout_query: z.unknown().optional(),
      callback_query: z.unknown().optional(),
      message: z.unknown().optional(),
    })
    .safeParse(input)
  if (!shape.success) return
  const u = shape.data
  if (u.pre_checkout_query) return preCheckout(u.pre_checkout_query, api, book, launch)
  if (u.callback_query) {
    const result = callback.safeParse(u.callback_query)
    if (!result.success) return
    const tap = result.data
    if (tap.message.chat.id !== tap.from.id) return
    const parts = /^(en|ru):([a-z0-9:]+)$/.exec(tap.data)
    if (!parts) return
    await api.call('answerCallbackQuery', { callback_query_id: tap.id }).catch(() => undefined)
    return privateChat(tap.from.id, parts[1] === 'ru' ? 'ru' : 'en', api, book, launch).action(
      parts[2],
    )
  }
  const payment = z
    .object({
      successful_payment: z.unknown().optional(),
      refunded_payment: z.unknown().optional(),
    })
    .safeParse(u.message)
  if (payment.success && (payment.data.successful_payment || payment.data.refunded_payment)) {
    const context = z.object({ chat }).safeParse(u.message)
    const detail = charge.safeParse(
      payment.data.successful_payment ?? payment.data.refunded_payment,
    )
    if (!detail.success || !context.success) throw Error('Reconcile payment notification')
    const {
      invoice_payload: ref,
      total_amount: stars,
      telegram_payment_charge_id: code,
    } = detail.data
    if (payment.data.refunded_payment) return book.refunded(ref, stars, code)
    const senderInfo = message.safeParse(u.message)
    const user = context.data.chat.id
    if (!senderInfo.success || senderInfo.data.from.id !== user) throw Error('Reconcile buyer')
    const access = await book.settle({ user, ref, stars, charge: code })
    if (!access) throw Error('Reconcile charge')
    if (!access.delivered && !access.revoked)
      await privateChat(user, access.lang, api, book, launch).deliver(access)
    return
  }
  const m = message.safeParse(u.message)
  if (!m.success || m.data.from.id !== m.data.chat.id || !m.data.text?.startsWith('/')) return
  const value = m.data.text.slice(1).trim()
  if (!/^[a-z]+(?: [a-z]+)?$/.test(value)) return
  const explicit = value === 'en' || value === 'ru'
  return privateChat(
    m.data.from.id,
    explicit ? value : locale(m.data.from.language_code),
    api,
    book,
    launch,
  ).action(explicit ? 'menu' : value)
}

import { z } from 'zod'
import type { Client } from 'pg'
import { ClosedChat, orderId, type BotAPI, userId } from './api'
import { handleUpdate } from './bot'
import type { Launch } from './config'
import { orderSecrets, orders, type OrderBook } from './orders'

export async function connectBot(db: Client, api: BotAPI, expected: string, key: string) {
  const guard = orderSecrets(key)
  const lock = await db.query<{ locked: boolean }>(
    'SELECT pg_try_advisory_lock(1936023916, 1818846821) AS locked',
  )
  if (!lock.rows[0].locked) throw Error('Busy bot worker')
  const profile = z
    .object({ id: userId, username: z.string().min(5), is_bot: z.literal(true) })
    .parse(await api.call('getMe', {}))
  if (profile.username !== expected) throw Error('Unexpected bot identity')
  const binding = guard.lookup('bot', profile.id)
  await db.query(
    `INSERT INTO sealife_bot.polling (binding,next_id) VALUES ($1,0) ON CONFLICT DO NOTHING`,
    [binding],
  )
  const existing = await db.query('SELECT 1 FROM sealife_bot.polling WHERE binding=$1', [binding])
  if (existing.rowCount !== 1) throw Error('Wrong bot database')
  return orders(db, key)
}

// The command is local to the operator. Chat updates can never request a Bot API refund.
export async function refundPayment(api: BotAPI, book: OrderBook, raw: string | undefined) {
  const ref = orderId.parse(raw)
  const detail = await book.refundDetails(ref)
  if (!detail) throw Error('No open receipt')
  await api.call('refundStarPayment', {
    user_id: detail.user,
    telegram_payment_charge_id: detail.charge,
  })
  await book.refunded(ref, detail.stars, detail.charge)
}

export async function poll(db: Client, api: BotAPI, book: OrderBook, review: () => Launch | null) {
  // Telegram may randomise the update number after a week without traffic.
  const cursor = await db.query<{
    offset_id: string
  }>(`SELECT CASE WHEN changed_at>clock_timestamp()-interval '24 hours'
      THEN next_id ELSE 0 END AS offset_id FROM sealife_bot.polling WHERE singleton`)
  const offset = z.coerce.number().int().nonnegative().parse(cursor.rows[0].offset_id)
  const raw = await api.call('getUpdates', {
    offset,
    limit: 1,
    timeout: 15,
    allowed_updates: ['message', 'pre_checkout_query', 'callback_query'],
  })
  const [update] = z
    .array(z.looseObject({ update_id: z.int().nonnegative() }))
    .max(1)
    .parse(raw)
  if (!update || update.update_id < offset) return
  try {
    await handleUpdate(update, api, book, review())
  } catch (error) {
    if (!(error instanceof ClosedChat)) throw error
    // Keep an undelivered order accessible through /quest if the buyer reopens the chat.
    console.warn('Private chat closed. Check for unpaid or undelivered orders.')
  }
  const changed = await db.query(
    'UPDATE sealife_bot.polling SET next_id=$1,changed_at=clock_timestamp() WHERE singleton',
    [update.update_id + 1],
  )
  if (!changed.rowCount) throw Error('Missing cursor')
}

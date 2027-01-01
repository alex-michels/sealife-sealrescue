// @vitest-environment node
import { readFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { Client } from 'pg'
import { expect, it } from 'vitest'
import { connectBot, poll, refundPayment } from '@/telegram/poll'
import { handleUpdate } from '@/telegram/bot'
import { orders } from '@/telegram/orders'
import { immediateNotice, termsNotice } from '@/telegram/config'
import { quest } from '@/telegram/coast'
import { capture, command, click, from, chat, review, user } from '../fixtures/telegram'

const uri = process.env.DATABASE_URI_TEST
const testDb = uri && URL.parse(uri)
const isolated =
  testDb &&
  ['localhost', '127.0.0.1', '[::1]'].includes(testDb.hostname) &&
  /^\/[a-z0-9_]+_test$/.test(testDb.pathname) &&
  !testDb.search &&
  !testDb.hash

async function local(run: (client: Client, key: string) => Promise<void>) {
  const client = new Client({ connectionString: uri })
  await client.connect()
  try {
    await client.query('BEGIN')
    const script = await readFile('docs/migrations/M4-T01-stars.sql', 'utf8')
    await client.query(script)
    await client.query(script)
    await run(client, randomBytes(32).toString('base64url'))
  } finally {
    await client.query('ROLLBACK')
    await client.end()
  }
}

it.skipIf(!isolated)(
  'M4-T01 · binds consent, amount, purchase and fulfilment to one user, with durable receipts and refund',
  () =>
    local(async (db, key) => {
      const { api, calls } = capture()
      const book = await connectBot(db, api, review.bot, key)
      const run = (input: unknown) => handleUpdate(input, api, book, review)
      await run(click('ru:quest:0:1'))
      expect(calls.at(-1)?.params.text).not.toContain(quest[0].detail.ru)
      await run(command('/quest'))
      expect(calls.at(-1)?.params.text).toContain(termsNotice.ru)
      const ref = JSON.stringify(calls.at(-1)).match(/ru:agree:([0-9a-f]{32})/)![1]
      expect(await book.checkout(user, ref, 38, 'bad', review)).toBe(false)
      expect(await book.terms(user + 1, ref, review, 'ru')).toBeUndefined()
      expect(await book.terms(user, ref, review, 'en')).toBeUndefined()
      expect(
        await book.terms(user, ref, { ...review, legalRevision: '0'.repeat(64) }, 'ru'),
      ).toBeUndefined()
      await run(click('ru:now:' + ref))
      expect(calls.at(-1)?.method).toBe('sendMessage')
      await run(click('ru:agree:' + ref))
      expect(calls.at(-1)?.params.text).toBe(immediateNotice.ru)
      await run(click('ru:now:' + ref))
      const invoice = calls.at(-1)
      expect(invoice).toMatchObject({
        method: 'sendInvoice',
        params: {
          payload: ref,
          currency: 'XTR',
          provider_token: '',
          prices: [{ amount: 38 }],
          chat_id: user,
          protect_content: true,
          start_parameter: 'quest',
        },
      })
      expect(JSON.stringify(invoice)).not.toMatch(/email|need_phone_number|need_name/i)
      const detail = { currency: 'XTR', total_amount: 38, invoice_payload: ref }
      const checkout = { pre_checkout_query: { ...detail, from, id: 'first-query' } }
      const event = { ...detail, telegram_payment_charge_id: 'private-charge-reference' }
      const paid = { message: { from, chat, successful_payment: event } }
      await expect(run(paid)).rejects.toThrow('Reconcile')
      expect(await book.checkout(user + 1, ref, 38, 'bad', review)).toBe(false)
      expect(await book.checkout(user, ref, 39, 'bad', review)).toBe(false)
      expect(await book.checkout(user, ref, 38, 'bad', { ...review, sales: undefined })).toBe(false)
      await run(checkout)
      expect(calls.at(-1)).toMatchObject({ method: 'answerPreCheckoutQuery', params: { ok: true } })
      await run(checkout)
      expect(calls.at(-1)?.params.ok).toBe(true)
      expect(await book.access(user, 'quest')).toBeUndefined()
      expect(await book.checkout(user, ref, 38, 'second', review)).toBe(false)
      expect(await book.offer(user, 'ru', 'quest', review)).toBeUndefined()
      await expect(
        run({ message: { chat, from, successful_payment: { ...event, total_amount: 37 } } }),
      ).rejects.toThrow('Reconcile')
      await handleUpdate(paid, api, book, null)
      expect(calls.at(-2)?.method).toBe('sendDocument')
      const contract = await (calls.at(-2)?.params.data as Blob).text()
      for (const item of [
        'Оплачено',
        ref,
        termsNotice.ru,
        immediateNotice.ru,
        '38 XTR',
        review.legalRevision,
      ])
        expect(contract).toContain(item)
      expect(calls.at(-1)?.params.text).toContain(quest[0].question.ru)
      const count = calls.length
      await run(paid)
      expect(calls).toHaveLength(count)
      expect((await book.access(user, 'quest'))?.delivered).toBe(true)
      expect(await book.access(user + 1, 'quest')).toBeUndefined()
      await expect(book.agreement(user + 1, ref)).rejects.toThrow('Missing')
      await handleUpdate(command('/quest'), api, book, null)
      expect(calls.at(-1)?.params.text).toContain(quest[0].question.ru)
      for (const [index, card] of quest.entries()) {
        await run(click('ru:quest:' + index + ':' + card.answer))
        expect(calls.at(-1)?.params.text).toContain(card.detail.ru)
      }
      expect(calls.at(-1)?.params.text).toContain('восстановлены')
      const stored = JSON.stringify((await db.query('SELECT * FROM sealife_bot.orders')).rows)
      for (const raw of [
        'never persist',
        'private_username',
        String(user),
        event.telegram_payment_charge_id,
        'first-query',
        immediateNotice.ru,
      ])
        expect(stored).not.toContain(raw)
      await expect(book.refunded(ref, 38, 'foreign')).rejects.toThrow()
      await refundPayment(api, book, ref)
      expect(calls.at(-1)).toMatchObject({
        method: 'refundStarPayment',
        params: { user_id: user, telegram_payment_charge_id: event.telegram_payment_charge_id },
      })
      await expect(refundPayment(api, book, ref)).rejects.toThrow()
      await run({ message: { chat, refunded_payment: event } })
      const afterRefund = calls.length
      await run(paid)
      expect(calls).toHaveLength(afterRefund)
      expect(await book.access(user, 'quest')).toBeUndefined()
      await run(click('ru:quest:2:1'))
      expect(calls.at(-1)?.params.text).not.toContain(quest[2].detail.ru)
      expect(await book.offer(user, 'en', 'quest', review)).toBeDefined()
    }),
)

it.skipIf(!isolated)(
  'M4-T01 · never acknowledges an interrupted delivery and recovers after the review expires',
  () =>
    local(async (db, key) => {
      const { api } = capture()
      const book = await connectBot(db, api, review.bot, key)
      await expect(
        connectBot(db, api, review.bot, randomBytes(32).toString('base64url')),
      ).rejects.toThrow('Wrong bot database')
      await expect(connectBot(db, api, 'otherbot', key)).rejects.toThrow('Unexpected bot identity')
      const offer = await book.offer(user, 'en', 'quest', review)
      const ref = offer!.ref
      await book.terms(user, ref, review, 'en')
      await book.consent(user, ref, review, 'en')
      expect(await book.checkout(user, ref, 38, 'first', review)).toBe(true)
      await db.query("UPDATE sealife_bot.orders SET created_at=now()-interval '2 days'")
      const update = {
        update_id: 41,
        message: {
          chat,
          from,
          successful_payment: {
            currency: 'XTR',
            invoice_payload: ref,
            total_amount: 38,
            telegram_payment_charge_id: 'paid',
          },
        },
      }
      const offset = async () =>
        Number((await db.query('SELECT next_id FROM sealife_bot.polling')).rows[0].next_id)
      let fail = true
      const stub = {
        ...api,
        call: async (method: string, params: Record<string, unknown>) => {
          if (method === 'getUpdates') return [update]
          if (fail && method === 'sendMessage') throw Error('offline')
          return !!params
        },
      }
      await expect(poll(db, stub, book, () => null)).rejects.toThrow('offline')
      expect(await offset()).toBe(0)
      expect((await book.access(user, 'quest'))?.delivered).toBe(false)
      fail = false
      await poll(db, stub, book, () => null)
      expect(await offset()).toBe(42)
      expect((await book.access(user, 'quest'))?.delivered).toBe(true)
      await poll(db, stub, book, () => null)
      expect(await offset()).toBe(42)
    }),
)

it.skipIf(!isolated)('M4-T01 · expires abandoned offers and caps the number of invoices', () =>
  local(async (db, key) => {
    const book = orders(db, key)
    for (let i = 0; i < 10; i++) expect(await book.offer(user, 'ru', 'quest', review)).toBeDefined()
    expect(await book.offer(user, 'ru', 'quest', review)).toBeUndefined()
    const ref = (await db.query('SELECT ref FROM sealife_bot.orders LIMIT 1')).rows[0].ref
    await db.query("UPDATE sealife_bot.orders SET created_at=now()-interval '25 hours'")
    expect(await book.terms(user, ref, review, 'ru')).toBeUndefined()
    await db.query('SELECT sealife_bot.expire_offers()')
    expect((await db.query('SELECT ref FROM sealife_bot.orders')).rows).toHaveLength(0)
  }),
)

// @vitest-environment node
import { expect, it } from 'vitest'
import { capture, command, click, from, chat, review, user } from '../fixtures/telegram'
import { isolated, local } from '../fixtures/telegram-db'
import { handleUpdate } from '@/telegram/bot'
import { orders } from '@/telegram/orders'
import type { Launch } from '@/telegram/config'

it.skipIf(!isolated)(
  'M4-T02 · sell one kit, isolate the quest, reopen either language, respect refunds and edition changes',
  () =>
    local(async (db, key) => {
      const { api, calls } = capture()
      const book = orders(db, key)
      const revision = 'd'.repeat(64)
      const launch: Launch = {
        ...review,
        sales: {
          ...review.sales!,
          classroom: { stars: 21, revision, filesReviewed: true, rightsReviewed: true },
        },
      }
      const assets = (lang: string) =>
        ['pdf', 'txt'].map((suffix) => ({
          name: lang + '.' + suffix,
          blob: new Blob([lang + suffix]),
        }))
      const run = (input: unknown) => handleUpdate(input, api, book, launch)
      await run(command('/classroom'))
      expect(JSON.stringify(calls.at(-1))).not.toContain('agree:')
      api.classroom = { revision, files: { en: assets('en'), ru: assets('ru') } }
      await run(command('/classroom'))
      const ref = JSON.stringify(calls.at(-1)).match(/ru:agree:([a-f0-9]{32})/)![1]
      await run(click('ru:agree:' + ref))
      await run(click('ru:now:' + ref))
      expect(calls.at(-1)).toMatchObject({
        method: 'sendInvoice',
        params: { prices: [{ amount: 21 }], start_parameter: 'classroom' },
      })
      const detail = { currency: 'XTR', total_amount: 21, invoice_payload: ref }
      const checkout = { pre_checkout_query: { ...detail, from, id: 'first-query' } }
      api.classroom.revision = 'b'.repeat(64)
      await run(checkout)
      expect(calls.at(-1)?.params.ok).toBe(false)
      api.classroom.revision = revision
      await run(checkout)
      expect(calls.at(-1)?.params.ok).toBe(true)
      expect(calls.some((c) => c.method === 'sendDocument')).toBe(false)
      const event = { ...detail, telegram_payment_charge_id: 'classroom-charge' }
      const paid = { message: { from, chat, successful_payment: event } }
      await run(paid)
      const files = () => calls.filter((c) => c.method === 'sendDocument').map((c) => c.params.name)
      expect(files()).toEqual(['SeaLife-' + ref + '.txt', 'ru.pdf', 'ru.txt'])
      expect((await book.access(user, 'classroom'))?.delivered).toBe(true)
      expect(await book.access(user, 'quest')).toBeUndefined()
      await run(paid)
      expect(files()).toHaveLength(3)
      await handleUpdate(click('en:classroom'), api, book, null)
      expect(files().slice(-2)).toEqual(['en.pdf', 'en.txt'])
      api.classroom.revision = 'c'.repeat(64)
      await run(command('/classroom'))
      expect(files()).toHaveLength(5)
      api.classroom.revision = revision
      await run({ message: { chat, refunded_payment: event } })
      await run(command('/classroom'))
      expect(files()).toHaveLength(5)
      expect(await book.access(user, 'classroom')).toBeUndefined()
    }),
)

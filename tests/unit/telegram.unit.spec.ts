import { describe, expect, it, vi } from 'vitest'
import { Client } from 'pg'
import { supportLinks } from '@/support/channels'
import { ClosedChat, telegram } from '@/telegram/api'
import { orders, orderSecrets } from '@/telegram/orders'
import { handleUpdate } from '@/telegram/bot'
import { quest, quiz, evidence, verified } from '@/telegram/coast'
import { readLaunch, products, revision } from '@/telegram/config'
import { capture, command, click, from, chat, review, user } from '../fixtures/telegram'

const key = Buffer.alloc(32, 13).toString('base64url')
const book = orders(new Client(), key)
const launch = (changes: Record<string, unknown> = {}) =>
  readLaunch(JSON.stringify({ ...review, ...changes }), review.legalRevision, '2027-01-14')

it('M3-T08 · the website deep link opens the approved reaction post without an invoice or a sale', async () => {
  const links = supportLinks(
    'ru',
    JSON.stringify({
      revision: review.legalRevision,
      operatorApproved: true,
      checkedOn: review.checkedOn,
      validThrough: review.validThrough,
      providers: [{ provider: 'stars', bot: review.bot }],
    }),
    review.legalRevision,
    review.checkedOn,
  )
  const target = new URL(links[0].href)
  expect(target.origin + target.pathname).toBe('https://t.me/' + review.bot)
  expect([...target.searchParams]).toEqual([['start', 'support']])
  const update = command('/start ' + target.searchParams.get('start'))
  const { api, calls } = capture()
  await handleUpdate(update, api, book, launch({ sales: undefined }))
  expect(calls.map((c) => c.method)).toEqual(['sendMessage'])
  expect(calls[0].params.text).toContain('для совершеннолетних')
  expect(calls[0].params.text).toContain('видимости')
  expect(calls[0].params.reply_markup).toMatchObject({
    inline_keyboard: [[{ url: 'https://t.me/SeaLifeExample/73' }], [{ callback_data: 'ru:menu' }]],
  })
  await handleUpdate(update, api, book, launch({ support: undefined }))
  expect(calls.map((c) => c.method)).toEqual(['sendMessage', 'sendMessage'])
  expect(calls[1].params.text).toContain('недоступно')
  expect(JSON.stringify(calls[1])).not.toContain('t.me/')
})

describe('M4-T01 · reviewed private Telegram chat', () => {
  it('starts closed and invalidates approvals on changes', () => {
    expect(launch()).toEqual(review)
    expect(launch({ support: undefined, sales: undefined })).toBeTruthy()
    expect(readLaunch(JSON.stringify(review), null)).toBeNull()
    expect(readLaunch('')).toBeNull()
    expect(readLaunch('not json', review.legalRevision)).toBeNull()
    for (const entry of [
      { checkedOn: '2027-02-12' },
      { validThrough: '2027-01-12' },
      { validThrough: '2027-08-31' },
      { legalRevision: '0'.repeat(64) },
      { contentRevision: revision.slice(1) },
      { contentReviewed: false },
      { support: { ...review.support, channel: 'foo.com/url' } },
      { sales: { ...review.sales, disputesStaffed: false } },
      { sales: { ...review.sales, questStars: -10 } },
      { sales: { ...review.sales, questStars: 10.1 } },
      { gateway: 'no' },
    ]) {
      expect(launch(entry)).toBeNull()
    }
    for (const item of Object.values(products)) {
      for (const lang of ['en', 'ru'] as const) {
        expect(item.title[lang].length).toBeLessThanOrEqual(32)
        expect(item.description[lang].length).toBeLessThanOrEqual(255)
      }
    }
  })
  it('keeps the existing test key separate from encrypted receipts and the database index', () => {
    expect(() => orderSecrets('wrong')).toThrow()
    const secret = orderSecrets(key)
    const value = secret.seal('entry', 'сохранено')
    expect(secret.open('entry', value)).toBe('сохранено')
    expect(secret.lookup('buyer', 123)).toHaveLength(64)
    expect(secret.lookup('buyer', 123)).not.toBe(secret.lookup('charge', 123))
  })
  it('ignores group chats, mismatched senders, private text and bots', async () => {
    const { api, calls } = capture()
    for (const input of [
      null,
      command('private text'),
      { message: { from, chat: { ...chat, type: 'group' }, text: '/quiz' } },
      { message: { from: { ...from, is_bot: true }, chat, text: '/quiz' } },
      {
        callback_query: {
          id: 'query',
          from,
          message: { chat: { ...chat, id: user + 1 } },
          data: 'en:quiz',
        },
      },
      { callback_query: { id: 'query', from, message: { chat }, data: 'de:quiz' } },
      { message: { chat: { ...chat, id: user + 1 }, from, text: '/start' } },
    ])
      await handleUpdate(input, api, book, review)
    expect(calls).toHaveLength(0)
  })
  it('preserves RU and EN, offers help without a sale and links to a voluntary channel reaction only after approval', async () => {
    const { api, calls } = capture()
    for (const value of [
      '/ru',
      '/en',
      '/terms',
      '/privacy',
      '/paysupport',
      '/start support',
      '/quiz',
    ]) {
      await handleUpdate(command(value), api, book, null)
    }
    expect(calls[0].params.text).toContain('/ru/terms')
    expect(calls[1].params.text).toContain('/en/terms')
    expect(calls[4].params.text).toContain('/ru/legal-notice')
    expect(JSON.stringify(calls)).not.toContain('t.me/')
    await handleUpdate(command('/start support'), api, book, review)
    expect(JSON.stringify(calls.at(-1))).toContain('https://t.me/SeaLifeExample/73')
    await handleUpdate(click('en:donate'), api, book, review)
    expect(calls.at(-1)?.params.text).toContain('Optional')
    expect(calls.every((c) => c.method !== 'sendInvoice')).toBe(true)
    await handleUpdate(
      { message: { chat, from: { ...from, language_code: 'de' }, text: '/start' } },
      api,
      book,
      review,
    )
    expect(calls.at(-1)?.params.text).toContain('/en/privacy')
    expect(JSON.stringify(calls)).not.toMatch(/private_username|never persist/)
  })
  it('provides cited answers and retries without storage or a checkout', async () => {
    const { api, calls } = capture()
    await handleUpdate(command('/quiz'), api, book, review)
    expect(calls[0].params.text).toContain(quiz[0].question.ru)
    for (const card of [...quiz, ...quest]) expect(evidence[card.source]).toMatch(/^https:\/\//)
    for (const [index, card] of quiz.entries()) {
      await handleUpdate(click('en:quiz:' + index), api, book, review)
      expect(calls.at(-1)?.params.text).toContain(verified.checkedAt)
      for (const answer of [1 - card.answer, card.answer]) {
        await handleUpdate(click('en:quiz:' + index + ':' + answer), api, book, review)
        const params = calls.at(-1)?.params
        expect(params?.text).toContain(evidence[card.source])
        expect(params?.text).toContain(card.detail.en)
        if (answer !== card.answer) expect(JSON.stringify(params)).toContain('Try again')
      }
    }
    expect(calls.at(-1)?.params.text).toContain('complete')
    expect(calls.every((c) => ['answerCallbackQuery', 'sendMessage'].includes(c.method))).toBe(true)
  })
  it('declines malformed or expired pre-checkout requests and refuses to grant access on pre-checkout', async () => {
    const { api, calls } = capture()
    for (const change of [
      { currency: 'EUR' },
      { total_amount: -1 },
      { invoice_payload: 'other' },
      {},
    ]) {
      await handleUpdate(
        {
          pre_checkout_query: {
            id: 'query',
            from,
            currency: 'XTR',
            total_amount: 38,
            invoice_payload: 'b'.repeat(32),
            ...change,
          },
        },
        api,
        book,
        Object.keys(change).length ? review : null,
      )
    }
    expect(calls).toHaveLength(4)
    for (const request of calls)
      expect(request).toMatchObject({ method: 'answerPreCheckoutQuery', params: { ok: false } })
    await expect(
      handleUpdate(
        { message: { chat, from, successful_payment: { currency: 'USD' } } },
        api,
        book,
        review,
      ),
    ).rejects.toThrow('Reconcile')
  })
  it('strictly checks transport responses, keeps the token out of errors and accepts private attachments', async () => {
    const token = '569078:' + 'A'.repeat(28)
    const transport = vi.fn<typeof fetch>(async () =>
      Response.json({ ok: true, result: { message_id: 123, chat } }),
    )
    const api = telegram(token, transport)
    await api.call('sendMessage', { chat_id: user, text: 'sample' })
    await api.file(user, 'contract.txt', new Blob(['contract']))
    expect(transport.mock.calls[0][1]).toMatchObject({ method: 'POST', redirect: 'error' })
    expect(transport.mock.calls[1][1]?.body).toBeInstanceOf(FormData)
    await expect(api.call('sendInvoice', { chat_id: user + 1 })).rejects.toThrow(
      'Telegram request failed',
    )
    transport.mockRejectedValueOnce(Error(token))
    await expect(api.call('getUpdates', {})).rejects.toThrow(
      /^Telegram request failed: getUpdates$/,
    )
    transport.mockResolvedValueOnce(new Response(null, { status: 403 }))
    await expect(api.call('sendMessage', { chat_id: user, text: 'sample' })).rejects.toBeInstanceOf(
      ClosedChat,
    )
    transport.mockResolvedValueOnce(new Response(null, { status: 400 }))
    expect(await api.call('answerPreCheckoutQuery', {})).toBe(false)
    expect(() => telegram('bad')).toThrow()
  })
})

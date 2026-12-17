import { expect, it, vi } from 'vitest'
import { runOwnerDigest } from '../../src/agents/ownerDigest'

const sample = {
  day: '2026-12-16',
  runs: 5,
  failed: 1,
  running: 2,
  unknownCosts: 1,
  micros: 1230004,
  newProposals: 4,
  proposals: 8,
  centers: 3,
  translations: 2,
  submitted: 1,
  decisions: 10,
  moderation: 5,
  reports: 1,
  state: 'new',
}
const env = { DIGEST_CHAT_ID: '123456789123', DIGEST_BOT_TOKEN: '42:' + 'test_only'.repeat(4) }
const chat = { id: Number(env.DIGEST_CHAT_ID), type: 'private' }
const ok = (result: unknown) => Response.json({ ok: true, result })
const setup = (data: unknown = sample) => {
  const store = {
    summary: vi.fn(async () => data),
    claim: vi.fn(async (day: string) => day === sample.day),
    confirm: vi.fn(async (day: string) => day === sample.day),
  }
  const transport = vi.fn<typeof fetch>(async (url) =>
    String(url).endsWith('/getChat') ? ok(chat) : ok({ chat, message_id: 23 }),
  )
  const send = () => runOwnerDigest(store, ['--send'], env, transport)
  return { store, transport, send }
}

it('prints only aggregates by default, even with live credentials configured', async () => {
  const { store, transport } = setup()
  const message = await runOwnerDigest(store, [], env, transport)
  expect(message).toContain('2026-12-16 UTC')
  expect(message).toContain('1,230004 USD')
  expect(message).toContain('Запуски без данных о расходах · 1')
  expect(message).toContain('Обращения · поступило 1, решений 10')
  expect(message).toContain('по центрам 3, по переводам 2')
  expect(message).toContain('Сначала проверьте жалобы')
  expect(message).toContain('Проверьте журнал')
  expect(message).not.toContain(env.DIGEST_CHAT_ID)
  expect(await runOwnerDigest(store, ['--dry-run'], {}, transport)).toBe(message)
  expect(transport).not.toHaveBeenCalled()
  expect(store.claim).not.toHaveBeenCalled()
  expect(store.confirm).not.toHaveBeenCalled()
})

it('distinguishes zero USD from unknown costs and omits inapplicable alerts', async () => {
  for (const [unknownCosts, expected] of [
    [5, 'нет данных'],
    [0, '0,000000 USD'],
  ] as const) {
    const { store, transport } = setup({
      ...sample,
      failed: 0,
      reports: 0,
      micros: 0,
      unknownCosts,
    })
    const message = await runOwnerDigest(store, [], {}, transport)
    expect(message).toContain(expected)
    expect(message).not.toContain('проверьте')
    expect(message).not.toContain('Проверьте')
  }
})

it('rejects invalid flags, unsafe credentials and non-private IDs before doing work', async () => {
  const { store, transport } = setup()
  const invalid = [
    { args: ['--send', '--dry-run'], env },
    { args: ['--send', '--send'], env },
    { args: ['--live'], env },
    { args: ['--send'], env: { ...env, DIGEST_BOT_TOKEN: '42:abc/../../x' } },
    ...['', '0', '-123', '@public', '1e5', '4503599627370496'].map((id) => ({
      args: ['--send'],
      env: { ...env, DIGEST_CHAT_ID: id },
    })),
  ]
  for (const item of invalid)
    await expect(runOwnerDigest(store, item.args, item.env, transport)).rejects.toMatchObject({
      stage: 'configuration',
    })
  expect(store.summary).not.toHaveBeenCalled()
  expect(transport).not.toHaveBeenCalled()
})

it('fails closed on extra PII, invalid fields or a database exception', async () => {
  for (const invalid of [
    { contactHandle: 'sensitive' },
    { day: '2026-13-01' },
    { submitted: -1 },
    { reports: 6 },
    { micros: NaN },
    { runs: 2 },
    { centers: 7 },
    { unknownCosts: 5 },
  ]) {
    const { send, transport } = setup({ ...sample, ...invalid })
    await expect(send()).rejects.toMatchObject({ stage: 'summary' })
    expect(transport).not.toHaveBeenCalled()
  }
  const { send, store } = setup()
  store.summary.mockRejectedValue(new Error('postgres://sensitive'))
  await expect(send()).rejects.toThrow(/^summary$/)
})

it('verifies a private chat, claims the day, then submits once and confirms', async () => {
  const { store, transport, send } = setup()
  const preview = await runOwnerDigest(store, [], {}, transport)
  expect(await send()).toBe('2026-12-16 UTC · confirmed')
  expect(transport).toHaveBeenCalledTimes(2)
  const [check, delivery] = transport.mock.calls
  const root = `https://api.telegram.org/bot${env.DIGEST_BOT_TOKEN}`
  expect(check[0]).toBe(root + '/getChat')
  expect(delivery[0]).toBe(root + '/sendMessage')
  for (const [, request] of transport.mock.calls) {
    expect(request).toMatchObject({
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
    })
    expect(request?.signal).toBeInstanceOf(AbortSignal)
  }
  expect(JSON.parse(String(check[1]?.body))).toEqual({ chat_id: chat.id })
  expect(JSON.parse(String(delivery[1]?.body))).toEqual({
    chat_id: chat.id,
    text: preview,
    protect_content: true,
  })
  expect(store.claim).toHaveBeenCalledWith(sample.day)
  expect(store.confirm).toHaveBeenCalledWith(sample.day)
  expect(store.claim.mock.invocationCallOrder[0]).toBeGreaterThan(
    transport.mock.invocationCallOrder[0],
  )
  expect(store.claim.mock.invocationCallOrder[0]).toBeLessThan(
    transport.mock.invocationCallOrder[1],
  )
  expect(store.confirm.mock.invocationCallOrder[0]).toBeGreaterThan(
    transport.mock.invocationCallOrder[1],
  )
})

it('does not deliver to a group, a different chat or an unverified destination', async () => {
  for (const response of [
    ok({ ...chat, type: 'group' }),
    ok({ ...chat, id: 8 }),
    Response.json({ ok: false }),
    new Response(null, { status: 302 }),
  ]) {
    const { transport, store, send } = setup()
    transport.mockResolvedValueOnce(response)
    await expect(send()).rejects.toMatchObject({ stage: 'recipient' })
    expect(transport).toHaveBeenCalledTimes(1)
    expect(store.claim).not.toHaveBeenCalled()
  }
})

it('only the winner of a concurrent claim reaches sendMessage', async () => {
  const { send, transport, store } = setup()
  store.claim.mockResolvedValueOnce(true).mockResolvedValue(false)
  const results = await Promise.allSettled([send(), send()])
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  expect(transport.mock.calls.filter(([url]) => String(url).endsWith('/sendMessage'))).toHaveLength(
    1,
  )
  expect(store.confirm).toHaveBeenCalledTimes(1)
})

it('does not automatically redeliver after a timeout, uncertain commit or duplicate run', async () => {
  const { send, transport, store } = setup()
  transport.mockResolvedValueOnce(ok(chat)).mockRejectedValueOnce(new Error(env.DIGEST_BOT_TOKEN))
  await expect(send()).rejects.toThrow(/^unresolved$/)
  expect(store.confirm).not.toHaveBeenCalled()
  store.summary.mockResolvedValueOnce({ ...sample, state: 'pending' })
  await expect(send()).rejects.toMatchObject({ stage: 'unresolved' })
  store.summary.mockResolvedValueOnce({ ...sample, state: 'sent' })
  expect(await send()).toBe('2026-12-16 UTC · already confirmed')
  expect(transport).toHaveBeenCalledTimes(2)
  expect(store.claim).toHaveBeenCalledTimes(1)
})

it('treats a wrong recipient in the receipt or a lost confirmation as unresolved', async () => {
  const { send, transport, store } = setup()
  transport
    .mockResolvedValueOnce(ok(chat))
    .mockResolvedValueOnce(ok({ chat: { ...chat, id: 4 }, message_id: 1 }))
  await expect(send()).rejects.toThrow(/^unresolved$/)
  expect(store.confirm).not.toHaveBeenCalled()
  const next = setup()
  next.store.confirm.mockResolvedValue(false)
  await expect(next.send()).rejects.toThrow(/^unresolved$/)
  expect(next.transport).toHaveBeenCalledTimes(2)
})

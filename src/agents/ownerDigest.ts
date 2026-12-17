import { z } from 'zod'

const count = z.int().nonnegative()
const snapshot = z
  .strictObject({
    day: z.iso.date(),
    runs: count,
    failed: count,
    running: count,
    unknownCosts: count,
    micros: count,
    newProposals: count,
    proposals: count,
    centers: count,
    translations: count,
    submitted: count,
    decisions: count,
    moderation: count,
    reports: count,
    state: z.enum(['new', 'pending', 'sent']),
  })
  .refine(
    (s) =>
      s.failed + s.running <= s.runs &&
      s.unknownCosts <= s.runs &&
      (s.unknownCosts < s.runs || s.micros === 0) &&
      s.centers + s.translations <= s.proposals &&
      s.reports <= s.moderation,
  )

const destination = z.object({
  DIGEST_CHAT_ID: z
    .string()
    .regex(/^[1-9]\d{0,15}$/)
    .transform(Number)
    .pipe(
      z
        .int()
        .positive()
        .max(2 ** 52 - 1),
    ),
  DIGEST_BOT_TOKEN: z.string().regex(/^[1-9]\d{0,19}:[a-zA-Z0-9_-]{20,128}$/),
})

export interface DigestStore {
  summary(): Promise<unknown>
  claim(day: string): Promise<boolean>
  confirm(day: string): Promise<boolean>
}

function format(s: z.infer<typeof snapshot>): string {
  const dollars = BigInt(s.micros)
  const fraction = String(dollars % 1_000_000n).padStart(6, '0')
  const known = s.runs > s.unknownCosts ? `${dollars / 1_000_000n},${fraction} USD` : 'нет данных'
  return [
    `SeaLife и Seal Rescue · ${s.day} UTC`,
    '',
    `Обращения · поступило ${s.submitted}, решений ${s.decisions}`,
    `Новые предложения · ${s.newProposals}`,
    `Запуски агентов · ${s.runs}, с ошибкой ${s.failed}, в работе ${s.running}`,
    `Учтённые расходы · ${known}`,
    ...(s.unknownCosts ? [`Запуски без данных о расходах · ${s.unknownCosts}`] : []),
    '',
    'Сейчас ждут проверки',
    `Обращения · ${s.moderation}, из них жалоб ${s.reports}`,
    `Предложения · ${s.proposals}, из них по центрам ${s.centers}, по переводам ${s.translations}`,
    ...(s.reports ? ['Сначала проверьте жалобы в очереди модерации.'] : []),
    ...(s.failed ? ['Проверьте журнал запусков агентов.'] : []),
  ].join('\n')
}

type Stage = 'configuration' | 'summary' | 'recipient' | 'unresolved'
export class DigestFailure extends Error {
  constructor(public readonly stage: Stage) {
    super(stage)
    this.name = 'DigestFailure'
  }
}

function bot(
  { DIGEST_CHAT_ID: chatId, DIGEST_BOT_TOKEN: token }: z.infer<typeof destination>,
  transport: typeof fetch,
) {
  const privateChat = z.object({ id: z.literal(chatId), type: z.literal('private') })
  async function post(method: 'getChat' | 'sendMessage', text?: string): Promise<unknown> {
    const response = await transport(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        chat_id: chatId,
        ...(text ? { text, protect_content: true } : {}),
      }),
    })
    if (!response.ok) throw new Error()
    return z.object({ ok: z.literal(true), result: z.unknown() }).parse(await response.json())
      .result
  }
  return {
    async check() {
      privateChat.parse(await post('getChat'))
    },
    async send(text: string) {
      z.object({ chat: privateChat, message_id: z.int().positive() }).parse(
        await post('sendMessage', text),
      )
    },
  }
}

// Never propagate DB errors, exception causes, tokens, chat metadata or request URLs.
export async function runOwnerDigest(
  store: DigestStore,
  args: string[],
  env: Record<string, string | undefined>,
  transport: typeof fetch,
): Promise<string> {
  let stage: Stage = 'configuration'
  try {
    const send = args.length === 1 && args[0] === '--send'
    if (args.length && !send && !(args.length === 1 && args[0] === '--dry-run')) throw new Error()
    const telegram = send ? bot(destination.parse(env), transport) : null

    stage = 'summary'
    const s = snapshot.parse(await store.summary())
    const message = format(s)
    if (!telegram) return message
    if (s.state === 'sent') return `${s.day} UTC · already confirmed`
    stage = 'unresolved'
    if (s.state === 'pending') throw new Error()

    stage = 'recipient'
    await telegram.check()
    // Each store operation is a separate transaction. No retry after entering this stage.
    stage = 'unresolved'
    if (!(await store.claim(s.day))) throw new Error()
    await telegram.send(message)
    if (!(await store.confirm(s.day))) throw new Error()
    return `${s.day} UTC · confirmed`
  } catch {
    throw new DigestFailure(stage)
  }
}

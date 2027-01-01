import { z } from 'zod'

const destination = z.object({
  chat: z
    .string()
    .regex(/^[1-9]\d{0,15}$/)
    .transform(Number)
    .pipe(
      z
        .int()
        .positive()
        .max(2 ** 52 - 1),
    ),
  token: z.string().regex(/^[1-9]\d{0,19}:[a-zA-Z0-9_-]{20,128}$/),
})

export function privateTelegram(
  recipient: { chat?: string; token?: string },
  transport: typeof fetch,
) {
  const { chat: chatId, token } = destination.parse(recipient)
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

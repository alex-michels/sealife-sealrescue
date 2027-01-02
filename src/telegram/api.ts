import type { Classroom } from './classroom'
import { z } from 'zod'

export class ClosedChat extends Error {}

export const userId = z
  .int()
  .min(1)
  .max(2 ** 52 - 1)
export const orderId = z.string().regex(/^[a-f0-9]{32}$/)
export const chargeId = z.string().min(1).max(1024)
export const starsAmount = z.int().min(1).max(10000)
type Method =
  | 'sendMessage'
  | 'sendInvoice'
  | 'getUpdates'
  | 'answerCallbackQuery'
  | 'answerPreCheckoutQuery'
  | 'getMe'
  | 'refundStarPayment'
type Params = Record<string, unknown>
export type BotAPI = {
  classroom?: Classroom
  call: (method: Method, params: Params) => Promise<unknown>
  file: (user: number, name: string, data: Blob) => Promise<void>
}

const sent = z.object({
  message_id: z.int().positive(),
  chat: z.object({ id: userId, type: z.literal('private') }),
})
const success = z.object({ ok: z.literal(true), result: z.unknown() })
export function telegram(token: string, transport: typeof fetch = fetch): BotAPI {
  if (!/^[1-9]\d{0,19}:[a-zA-Z0-9_-]{20,128}$/.test(token)) throw Error('Missing bot token')
  const request = async (
    method: Method | 'sendDocument',
    form: Params | FormData,
    user?: unknown,
  ) => {
    try {
      const multipart = form instanceof FormData
      const response = await transport('https://api.telegram.org/bot' + token + '/' + method, {
        method: 'POST',
        redirect: 'error',
        cache: 'no-store',
        credentials: 'omit',
        headers: multipart ? {} : { 'content-type': 'application/json' },
        body: multipart ? form : JSON.stringify(form),
        signal: AbortSignal.timeout(
          method === 'getUpdates' || multipart
            ? 25000
            : method === 'answerPreCheckoutQuery'
              ? 4500
              : 8000,
        ),
      })
      if (
        response.status === 403 &&
        ['sendDocument', 'sendMessage', 'sendInvoice'].includes(method)
      )
        throw new ClosedChat('Private delivery unavailable')
      if (response.status === 400 && method === 'answerPreCheckoutQuery') return false
      if (!response.ok) throw Error()
      const { result } = success.parse(await response.json())
      if (method === 'sendInvoice' || method === 'sendMessage' || method === 'sendDocument') {
        if (sent.parse(result).chat.id !== user) throw Error()
      } else if (method === 'getMe' || method === 'getUpdates') return result
      else if (result !== true) throw Error()
      return true
    } catch (error) {
      if (error instanceof ClosedChat) throw error
      throw Error('Telegram request failed: ' + method)
    }
  }
  return {
    call: (method, params) => request(method, params, params.chat_id),
    async file(user, name, data) {
      const form = new FormData()
      form.set('chat_id', String(userId.parse(user)))
      form.set('document', data, name)
      await request('sendDocument', form, user)
    },
  }
}

import type { BotAPI } from '@/telegram/api'
import { type Launch, revision } from '@/telegram/config'

export const review: Launch = {
  bot: 'ExampleSeaBot',
  legalRevision: 'f'.repeat(64),
  contentRevision: revision,
  checkedOn: '2027-01-01',
  validThrough: '2027-02-01',
  operatorApproved: true,
  contentReviewed: true,
  dataProcessingApproved: true,
  support: { channel: 'SeaLifeExample', post: 73, starReactionsVerified: true },
  sales: {
    questStars: 38,
    termsReviewed: true,
    withdrawalReviewed: true,
    taxesReviewed: true,
    disputesStaffed: true,
    deliveryTested: true,
  },
}
export const user = 1122334455
export const from = {
  id: user,
  is_bot: false,
  language_code: 'ru',
  first_name: 'never persist',
  username: 'private_username',
}
export const chat = { id: user, type: 'private' }
export const command = (text: string) => ({ message: { chat, from, text } })
export const click = (data: string) => ({
  callback_query: { data, message: { chat }, from, id: 'tap-01' },
})
export function capture() {
  const calls: { method: string; params: Record<string, unknown> }[] = []
  const api: BotAPI = {
    async call(method, params) {
      calls.push({ method, params })
      if (method === 'getMe') return { id: 342121, username: review.bot, is_bot: true }
      return true
    },
    async file(id, name, data) {
      calls.push({ method: 'sendDocument', params: { id, name, data } })
    },
  }
  return { api, calls }
}

// Shared by the form and the server. Keep Zod and the verification secret off the client.
export const reportAction = 'rescue_report'
export const messageLimit = 2000
export const handleLimit = 64
export const centerSlug = /^[a-z0-9][a-z0-9_-]{0,119}$/i

export function validHandle(value: string) {
  return (
    value === '' || (value.length <= handleLimit && /^@?[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/.test(value))
  )
}

export function validMessage(value: string) {
  return (
    value.trim().length > 0 &&
    value.length <= messageLimit &&
    !/[@﹫＠]|%40|mailto:/i.test(value) &&
    !value.includes('\0')
  )
}

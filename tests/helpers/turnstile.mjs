// Loaded with --import by Playwright only. Keep the real endpoint, validation and DB in the test.
const originalFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const url = input instanceof Request ? input.url : String(input)
  if (url !== 'https://challenges.cloudflare.com/turnstile/v0/siteverify') {
    return originalFetch(input, init)
  }
  const request = new Request(input, init)
  const body = new URLSearchParams(await request.text())
  const success =
    request.method === 'POST' &&
    body.get('secret') === 'playwright-secret' &&
    ['playwright-response', 'playwright-life'].includes(body.get('response'))
  return Response.json({ success, hostname: body.get('response') === 'playwright-life' ? 'sealife.info' : 'sealrescue.info', action: 'rescue_report' })
}

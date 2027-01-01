// SR-12. Deliberately fixed destinations. Only an explicit operator check contacts the public sites.
const origin = 'https://sealrun.sealife.info'
const canonical = (locale) => 'https://sealife.info/' + locale + '/games/seal-run'
const scenarios = [
  ['/', 'en'],
  ['/de', 'en'],
  ['/en/launch', 'en'],
  ['/rubble', 'en'],
  ['/ru', 'ru'],
  ['/ru/legacy?campaign=ignored', 'ru'],
  ['/?lang=ru', 'en'],
]
export async function inspectSealRun(head = fetch) {
  const read = (url) =>
    head(url, {
      method: 'HEAD',
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      cache: 'no-store',
    })
  const result = []
  for (const [path, locale] of scenarios) {
    const response = await read(origin + path)
    if (response.status !== 301 || response.headers.get('location') !== canonical(locale))
      throw Error('Incorrect Seal Run redirect for ' + path)
    result.push([path, response.status, locale])
  }
  for (const locale of ['en', 'ru']) {
    const response = await read(canonical(locale))
    if (
      response.status !== 200 ||
      !/^text\/html(?:;|$)/i.test(response.headers.get('content-type') ?? '')
    )
      throw Error('Unavailable Seal Run page for ' + locale)
  }
  return result
}
if (import.meta.main) {
  if (process.argv.length !== 3 || process.argv[2] !== '--live') {
    console.error('Use --live only after authorising launch and checking DNS.')
    process.exitCode = 2
  } else {
    try {
      console.table(await inspectSealRun())
    } catch {
      console.error('Seal Run check failed. Verify DNS, TLS, redirects and both game pages.')
      process.exitCode = 1
    }
  }
}

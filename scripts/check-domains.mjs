// M0-T03 · fixed production names only. Run after operator approval and DNS propagation.
import { resolve4, resolve6 } from 'node:dns/promises'
import { isIP } from 'node:net'
import { connect } from 'node:tls'
import { pathToFileURL } from 'node:url'

const hosts = ['sealife.info', 'sealrescue.info']
function address(ip) {
  return isIP(ip) === 6 ? new URL('http://[' + ip + ']/').hostname : ip
}
async function resolve(name, lookup) {
  try {
    return await lookup(name)
  } catch (error) {
    if (error.code === 'ENODATA') return []
    throw error
  }
}
async function expires(host) {
  return new Promise((ok, fail) => {
    const socket = connect({ host, port: 443, servername: host, rejectUnauthorized: true })
    socket.setTimeout(8000, () => socket.destroy(Error('TLS timeout')))
    socket.once('error', fail)
    socket.once('secureConnect', () => {
      const until = Date.parse(socket.getPeerCertificate().valid_to)
      socket.end()
      ok(until)
    })
  })
}

async function probe(url) {
  const response = await fetch(url, {
    method: 'HEAD',
    redirect: 'manual',
    signal: AbortSignal.timeout(10000),
    cache: 'no-store',
  })
  return response
}

/** Direct-to-origin profile. Every IPv4 and IPv6 answer must belong to this VPS. */
export async function inspectDomains(
  env,
  { v4 = resolve4, v6 = resolve6, certificate = expires, head = probe, now = Date.now() } = {},
) {
  const expected = []
  if (env.DOMAIN_IPV4) {
    if (isIP(env.DOMAIN_IPV4) !== 4) throw Error('Invalid DOMAIN_IPV4')
    expected.push(env.DOMAIN_IPV4)
  }
  if (env.DOMAIN_IPV6) {
    if (isIP(env.DOMAIN_IPV6) !== 6) throw Error('Invalid DOMAIN_IPV6')
    expected.push(address(env.DOMAIN_IPV6))
  }
  if (!expected.length) throw Error('Set DOMAIN_IPV4 or DOMAIN_IPV6 to an approved address')
  const report = []
  for (const root of hosts) {
    for (const host of [root, 'www.' + root]) {
      const [a, aaaa] = await Promise.all([resolve(host, v4), resolve(host, v6)])
      const answers = new Set([...a, ...aaaa].map(address))
      if (answers.size !== expected.length || expected.some((ip) => !answers.has(ip)))
        throw Error(host + ' DNS mismatch')
      const until = await certificate(host)
      const days = Math.floor((until - now) / 86400000)
      if (!Number.isFinite(days) || days < 14)
        throw Error(host + ' certificate lifetime below 14 days')
      const path = '/en/terms'
      const http = await head('http://' + host + path)
      if (
        ![301, 308].includes(http.status) ||
        http.headers.get('location') !== 'https://' + host + path
      )
        throw Error(host + ' HTTP redirect')
      const response = await head('https://' + host + path)
      if (host !== root) {
        if (
          response.status !== 308 ||
          response.headers.get('location') !== 'https://' + root + path
        )
          throw Error(host + ' canonical redirect')
      } else if (
        response.status !== 200 ||
        !/\bno-store\b/i.test(response.headers.get('cache-control') ?? '') ||
        response.headers.get('x-content-type-options') !== 'nosniff'
      ) {
        throw Error(host + ' dynamic page policy')
      }
      report.push({ host, days })
    }
  }
  return report
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (process.argv.length !== 3 || process.argv[2] !== '--live') {
    console.error('Manual check only. Verify deployment approval and specify --live.')
    process.exitCode = 2
  } else {
    try {
      console.table(await inspectDomains(process.env))
    } catch (error) {
      const issue = String(error.message)
      console.error(
        /^(?:Invalid DOMAIN_|Set DOMAIN_|(?:www\.)?seal(?:ife|rescue)\.info )/.test(issue)
          ? issue
          : 'Domain check failed. Verify DNS, TLS and host availability.',
      )
      process.exitCode = 1
    }
  }
}

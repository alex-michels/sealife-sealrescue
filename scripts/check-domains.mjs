// M0-T03 · fixed production names only. Run after operator approval and DNS propagation.
import { resolve4, resolve6 } from 'node:dns/promises'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { isIP } from 'node:net'
import { connect } from 'node:tls'
import { pathToFileURL } from 'node:url'

const hosts = ['sealife.info', 'sealrescue.info']
function address(ip) {
  return isIP(ip) === 6 ? new URL('http://[' + ip + ']/').hostname.slice(1, -1) : ip
}
async function resolve(name, lookup) {
  try {
    return await lookup(name)
  } catch (error) {
    if (error.code === 'ENODATA') return []
    throw error
  }
}
// Use exactly the address checked in DNS. Preserve the hostname in HTTP and TLS.
// A second implicit lookup can choose another family and mask a broken listener.
async function expires(host, ip) {
  return new Promise((ok, fail) => {
    const socket = connect({
      host: ip,
      port: 443,
      servername: host,
      rejectUnauthorized: true,
      signal: AbortSignal.timeout(8000),
    })
    socket.once('error', fail)
    socket.once('secureConnect', () => {
      const until = Date.parse(socket.getPeerCertificate().valid_to)
      socket.end()
      ok(until)
    })
  })
}

async function probe(url, ip) {
  const { protocol, hostname, pathname } = new URL(url)
  const request = protocol === 'https:' ? httpsRequest : httpRequest
  return new Promise((ok, fail) => {
    const req = request(
      {
        hostname: ip,
        method: 'HEAD',
        path: pathname,
        headers: { Host: hostname, 'Cache-Control': 'no-cache' },
        servername: hostname,
        rejectUnauthorized: true,
        agent: false,
        signal: AbortSignal.timeout(10000),
      },
      (response) => {
        const headers = new Headers()
        for (const name of ['location', 'cache-control', 'x-content-type-options']) {
          for (const value of response.headersDistinct[name] ?? []) headers.append(name, value)
        }
        response.resume()
        ok({ status: response.statusCode, headers })
      },
    )
    req.once('error', fail)
    req.end()
  })
}

async function inspectAddress(root, host, ip, certificate, head, now) {
  const endpoint = host + ' IPv' + isIP(ip)
  const days = Math.floor(((await certificate(host, ip)) - now) / 86400000)
  if (!Number.isFinite(days) || days < 14)
    throw Error(endpoint + ' certificate lifetime below 14 days')
  const path = '/en/terms'
  const http = await head('http://' + host + path, ip)
  if (
    ![301, 308].includes(http.status) ||
    http.headers.get('location') !== 'https://' + host + path
  )
    throw Error(endpoint + ' HTTP redirect')
  const response = await head('https://' + host + path, ip)
  if (host !== root) {
    if (response.status !== 308 || response.headers.get('location') !== 'https://' + root + path)
      throw Error(endpoint + ' canonical redirect')
  } else {
    const directives = (response.headers.get('cache-control') ?? '')
      .toLowerCase()
      .split(',')
      .map((d) => d.trim())
    if (
      response.status !== 200 ||
      !directives.includes('no-store') ||
      !directives.includes('private') ||
      directives.includes('public') ||
      response.headers.get('x-content-type-options') !== 'nosniff'
    )
      throw Error(endpoint + ' dynamic page policy')
  }
  return days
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
      let days = Infinity
      for (const ip of expected) {
        days = Math.min(days, await inspectAddress(root, host, ip, certificate, head, now))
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

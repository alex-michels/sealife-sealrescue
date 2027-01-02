import { request } from 'node:https'
import { chromium, type Browser } from 'playwright'
import { AgentError } from './cmsClient'
import {
  resolvePublicSource,
  sourceURL,
  MIN_SOURCE_TRUST,
  type ResearchSource,
} from './sourcePolicy'
import type { SourceSnapshot } from './researcherContract'

const MAX_HTML_BYTES = 2_000_000
export const MAX_SNAPSHOT_CHARS = 100_000

// These federal statutes declare legacy Latin-1 in <meta>, even when the TLS response
// omits a charset. Never reinterpret arbitrary Researcher or SEO input on this basis.
function decodeAuditPage(url: URL, bytes: Buffer, contentType: string): string {
  const declaration = /(?:^|;)\s*charset\s*=\s*["']?([\w.-]+)/i.exec(contentType)?.[1]
  const germanLaw = url.hostname === 'www.gesetze-im-internet.de'
  const meta = germanLaw
    ? /<meta\b[^>]*\bcharset\s*=\s*["']?([\w.-]+)/i.exec(
        bytes.subarray(0, 1024).toString('latin1'),
      )?.[1]
    : undefined
  const label = (declaration ?? meta ?? 'utf-8').toLowerCase()
  if (
    !['utf-8', 'utf8'].includes(label) &&
    !(germanLaw && ['iso-8859-1', 'windows-1252'].includes(label))
  )
    throw new AgentError('source_charset')
  return new TextDecoder(label, { fatal: true }).decode(bytes)
}

export interface AuditDocument {
  html: string
  headers: Record<string, string | undefined>
}

/** Browser never accesses the network. TLS uses the checked IP and original SNI/Host. */
async function downloadDocument(
  url: URL,
  kind: 'source' | 'page' | 'sitemap' | 'audit',
): Promise<AuditDocument> {
  const xml = kind === 'sitemap'
  const contentType = xml
    ? /^(application|text)\/xml(;|$)/i
    : kind === 'page' || kind === 'audit'
      ? /^(text\/html|application\/xhtml\+xml)(;|$)/i
      : /^(text\/html|application\/xhtml\+xml|text\/plain)(;|$)/i
  const address = await resolvePublicSource(url)
  return new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: address.address,
        family: address.family,
        servername: url.hostname,
        port: 443,
        method: 'GET',
        path: url.pathname + url.search,
        headers: {
          Host: url.host,
          Accept: xml ? 'application/xml,text/xml' : 'text/html,application/xhtml+xml,text/plain',
          'Accept-Encoding': 'identity',
          'User-Agent':
            kind === 'audit'
              ? 'SeaLife-Compliance/1.0'
              : kind === 'source'
                ? 'SeaLife-Researcher/1.0'
                : 'SeaLife-SEO/1.0',
        },
        signal: AbortSignal.timeout(15_000),
      },
      async (response) => {
        try {
          // Redirects require a new, explicitly approved canonical source URL.
          if (
            response.statusCode !== 200 ||
            !contentType.test(response.headers['content-type'] ?? '') ||
            (response.headers['content-encoding'] &&
              response.headers['content-encoding'] !== 'identity')
          ) {
            throw new AgentError('source_response_rejected')
          }
          const chunks: Buffer[] = []
          let size = 0
          for await (const chunk of response) {
            const bytes = Buffer.from(chunk)
            size += bytes.length
            if (size > MAX_HTML_BYTES) throw new AgentError('source_too_large')
            chunks.push(bytes)
          }
          const bytes = Buffer.concat(chunks)
          const type = response.headers['content-type'] ?? ''
          const text = kind === 'audit' ? decodeAuditPage(url, bytes, type) : bytes.toString('utf8')
          const html = /^text\/plain(?:;|$)/i.test(type)
            ? '<pre>' + text.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</pre>'
            : text
          // Keep the response body and header values transient. Never pass cookies downstream.
          const headers: AuditDocument['headers'] = {}
          if (kind === 'audit') {
            for (const name of [
              'x-frame-options',
              'x-content-type-options',
              'referrer-policy',
              'content-security-policy',
            ]) {
              const value = response.headers[name]
              if (typeof value === 'string') headers[name] = value
            }
          }
          resolve({ html, headers })
        } catch {
          response.destroy()
          reject(new AgentError('source_download_failed'))
        }
      },
    )
    req.on('error', () => reject(new AgentError('source_download_failed')))
    req.end()
  })
}

export async function downloadSource(url: URL, kind: 'source' | 'page' | 'sitemap' = 'source') {
  return (await downloadDocument(url, kind)).html
}

export const downloadAuditDocument = (url: URL) => downloadDocument(url, 'audit')

export async function extractSourceText(browser: Browser, html: string): Promise<string> {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    serviceWorkers: 'block',
    acceptDownloads: false,
  })
  try {
    await context.route('**/*', (route) => route.abort())
    const page = await context.newPage()
    await page.setContent(html, { waitUntil: 'domcontentloaded', timeout: 15_000 })
    await page
      .locator('script,style,noscript,template,iframe,object,embed')
      .evaluateAll((elements) => elements.forEach((element) => element.remove()))
    const text = (await page.locator('body').innerText({ timeout: 5_000 }))
      .split(/\r?\n/)
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join('\n')
    if (!text || text.length > MAX_SNAPSHOT_CHARS) throw new AgentError('source_text_rejected')
    return text
  } finally {
    await context.close()
  }
}

/** Chromium's OS sandbox is mandatory; failure does not fall back to --no-sandbox. */
export const launchSourceBrowser = () => chromium.launch({ headless: true, chromiumSandbox: true })

export async function fetchSourceSnapshot(
  source: ResearchSource,
  extract: (html: string) => Promise<string>,
  download = downloadSource,
  now: () => Date = () => new Date(),
): Promise<SourceSnapshot> {
  if ((source.trustLevel ?? 0) < MIN_SOURCE_TRUST) throw new AgentError('source_not_allowlisted')
  const url = sourceURL(source.url)
  const text = await extract(await download(url))
  if (!text || text.length > MAX_SNAPSHOT_CHARS) throw new AgentError('source_text_rejected')
  return { sourceId: source.id, url: source.url, checkedAt: now().toISOString(), text }
}

import { createHash } from 'node:crypto'
import type { Page } from 'playwright'
import { legalSlugs } from '../site/legalRoutes'
import { draftNote } from '../site/legal'
import { type Authority, type PageIssue, type PageTarget } from './complianceReport'
import type { AuditDocument } from './sourceFetcher'

// Inspect detached markup only. Never attach upstream nodes or store their text in Payload.
export async function inspectPublicPage(
  page: Page,
  target: PageTarget,
  document: AuditDocument,
): Promise<PageIssue[]> {
  const { headers, html } = document
  const issues = await page.evaluate(
    ({ source, t, slugs, draft }) => {
      const d = new DOMParser().parseFromString(source, 'text/html')
      const problems: PageIssue[] = []
      const tracker = d.querySelector(
        'script[data-domain],script[data-website-id],script[src*="plausible" i],script[src*="umami" i],script[src*="googletagmanager" i],script[src*="google-analytics" i]',
      )
      if (tracker) problems.push('tracker')
      d.querySelectorAll(
        'script,style,noscript,template,object,iframe,embed,[hidden],[aria-hidden=true]',
      ).forEach((n) => n.remove())
      const main = d.querySelector('main')
      if (
        d.documentElement.lang !== t.locale ||
        d.documentElement.dataset.site !== t.site ||
        !main?.querySelector('h1')?.textContent?.trim()
      )
        problems.push('identity')
      const links = Array.from(d.querySelectorAll('footer a[href]'))
        .filter((a) => a.textContent?.trim())
        .map((a) => a.getAttribute('href'))
      if (!slugs.every((s) => links.includes('/' + t.locale + '/' + s))) problems.push('footer')
      const text = main?.textContent ?? ''
      if (
        t.slug &&
        t.slug !== 'report' &&
        t.slug !== 'feedback' &&
        ((draft.trim() && text.includes(draft)) || /\[.+?\]|@example\.(?:org|com)/i.test(text))
      )
        problems.push('draft')
      if (
        t.slug === 'legal-notice' &&
        (!/MStV/i.test(text) || !/@/.test(text) || /@example\.(?:org|com)/i.test(text))
      )
        problems.push('contact')
      if (t.slug === 'cookies') {
        const controls = Array.from(d.querySelectorAll('main button')).map((b) =>
          b.textContent?.trim(),
        )
        const wanted =
          t.locale === 'ru'
            ? ['Включить аналитику', 'Отключить аналитику']
            : ['Enable analytics', 'Disable analytics']
        if (!wanted.every((label) => controls.includes(label))) problems.push('controls')
      }
      if (
        d.querySelector(
          'input[type=email i],input[autocomplete~="email" i],input[name*="email" i],textarea[name*="email" i]',
        )
      )
        problems.push('email')
      if (t.slug === 'legal-notice') {
        // With no German submission route, Impressum must point to the English form.
        const locale = t.locale === 'de' ? 'en' : t.locale
        const href = '/' + locale + (t.site === 'sealife' ? '/feedback' : '/report?review=1')
        if (!main?.querySelector('a[href="' + href + '"]')?.textContent?.trim())
          problems.push('reporting')
      }
      if (t.slug === 'report' || t.slug === 'feedback') {
        const form = main?.querySelector('form[method=post i]')
        const type = form?.querySelector<HTMLSelectElement>('select[name=submissionType]:enabled')
        const notice = type?.querySelector('option[value=report]:enabled')
        const appeal = type?.querySelector('option[value=appeal]:enabled')
        if (
          !notice?.textContent?.trim() ||
          !appeal?.textContent?.trim() ||
          !form?.querySelector('textarea[name=message][required]:enabled') ||
          !form.querySelector('button[type=submit]')?.textContent?.trim() ||
          !main?.querySelector('a[href="/' + t.locale + '/legal-notice"]')?.textContent?.trim() ||
          (t.review &&
            (type?.value !== 'report' ||
              !form.querySelector('input[type=url][name=location][required]:enabled') ||
              !form.querySelector(
                'input[type=checkbox][name=confirmed][required]:enabled:not(:checked)',
              ) ||
              !!form.querySelector('[name=nick]')))
        )
          problems.push('reporting')
      }
      return problems
    },
    { source: html, t: target, slugs: legalSlugs, draft: draftNote[target.locale] },
  )
  if (headers['x-content-type-options']?.toLowerCase() !== 'nosniff') issues.push('nosniff')
  if (
    !/^(?:sameorigin|deny)$/i.test(headers['x-frame-options'] ?? '') &&
    !/(?:^|;)\s*frame-ancestors\s+'(?:none|self)'\s*(?:;|$)/i.test(
      headers['content-security-policy'] ?? '',
    )
  )
    issues.push('framing')
  if (
    !/^(?:no-referrer|same-origin|strict-origin|strict-origin-when-cross-origin)$/i.test(
      headers['referrer-policy'] ?? '',
    )
  )
    issues.push('referrer')
  return issues
}

export async function digestAuthority(page: Page, rule: Authority, html: string) {
  const signal = await page.evaluate(
    ({ rule, html }) => {
      const d = new DOMParser().parseFromString(html, 'text/html')
      d.querySelectorAll(
        'script,style,noscript,template,object,embed,iframe,nav,footer,header',
      ).forEach((e) => e.remove())
      const body = d.body.textContent.toLowerCase().replace(/\s+/gu, ' ').trim()
      if (!rule.markers.every((m) => body.includes(m))) return null
      if (rule.kind === 'law') {
        if (!rule.anchor) return body
        const article = d.getElementById(rule.anchor)
        const text = article?.textContent?.toLowerCase().replace(/\s+/gu, ' ').trim()
        return text && text.length > 120 ? text : null
      }
      const urls = Array.from(d.querySelectorAll('a[href]')).map(
        (a) => a.getAttribute('href') ?? '',
      )
      const paths = urls.filter((href) =>
        rule.kind === 'github'
          ? /^\/(?:vercel\/next\.js|payloadcms\/payload)\/security\/advisories\/GHSA-[a-z0-9-]+$/i.test(
              href,
            ) && href.startsWith(new URL(rule.url).pathname + '/')
          : /^\/en\/blog\/vulnerability\/[a-z0-9-]+\/?$/i.test(href),
      )
      return [...new Set(paths)].sort().join('\n') || null
    },
    { rule, html },
  )
  return signal ? createHash('sha256').update(signal).digest('hex') : null
}

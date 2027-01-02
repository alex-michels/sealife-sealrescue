import { z } from 'zod'
import { privateTelegram } from './privateTelegram'
import type { SiteSnapshot } from './monitorPages'
import type { PerformanceSummary } from './monitorReports'
import { siteIds, sites } from '../site/config'

const count = z.int().nonnegative()
const queueSchema = z
  .strictObject({
    waiting: count,
    overdue: count,
    reports: count,
    running: count,
    stuck: count,
    failed: count,
  })
  .refine((row) => row.overdue <= row.waiting && row.stuck <= row.running)

export type MonitorDependencies = {
  sites(): Promise<SiteSnapshot[]>
  queues(): Promise<unknown>
  performance(): Promise<PerformanceSummary>
}
const notices = {
  tls: 'Проверьте сертификат TLS. Осталось менее 14 дней или соединение не удалось.',
  robots: 'Проверьте robots.txt и адрес карты сайта.',
  sitemap: 'Карта сайта недоступна, неполна или содержит недопустимые адреса.',
  unavailable: 'Не открывается одна из главных страниц.',
  links: 'Есть недоступные или неверно размеченные страницы.',
  partial: 'Обход ссылок не завершён.',
  browser: 'Не выполнена проверка сайтов. Проверьте Chromium и сетевое окружение.',
  database: 'Нет измерений очередей. Проверьте доступ к базе и агрегированное представление.',
  overdue: 'Предложения ожидают ревью более 48 часов.',
  reports: 'Жалобы ожидают проверки более суток.',
  stuck: 'Агент работает более часа.',
  failed: 'За последний час были неуспешные запуски агентов.',
  lighthouse: 'Для текущего выпуска нет полного отчёта Lighthouse.',
  performance: 'Превышен бюджет загрузки или доступности.',
  ci: 'Проверки выпуска в GitHub Actions завершились с ошибкой.',
}
type Notice = keyof typeof notices
export async function collectHealth(deps: MonitorDependencies) {
  const issues = new Map<string, string>()
  const add = (code: Notice, host?: string) => {
    const prefix = host ? host + ' ' : ''
    issues.set(prefix + code, prefix + notices[code])
  }
  const [pages, queues, perf] = await Promise.all([
    deps.sites().catch(() => null),
    deps
      .queues()
      .then((input) => queueSchema.parse(input))
      .catch(() => null),
    deps.performance().catch(() => null),
  ])
  if (
    !pages ||
    pages.length !== siteIds.length ||
    !siteIds.every((site) => pages.some((row) => row.site === site))
  )
    add('browser')
  else
    for (const row of pages) {
      const host = sites[row.site].domain
      if (row.days === null || row.days < 14) add('tls', host)
      if (!row.robots) add('robots', host)
      if (!row.sitemap) add('sitemap', host)
      if (row.homeFailures) add('unavailable', host)
      if (row.broken > row.homeFailures) add('links', host)
      if (row.incomplete || row.checked < 2) add('partial', host)
    }
  if (!queues) add('database')
  else
    for (const key of ['overdue', 'reports', 'stuck', 'failed'] as const)
      if (queues[key] > 0) add(key)
  if (!perf || perf.failures === null) add('lighthouse')
  if (perf?.failures) add('performance')
  if (perf?.ciFailed) add('ci')
  return {
    at: new Date().toISOString(),
    sites: pages,
    queues,
    lighthouse: perf,
    codes: [...issues.keys()].sort(),
    alerts: [...issues.values()],
  }
}
export type Health = Awaited<ReturnType<typeof collectHealth>>
export type Delivery = { codes: string[]; status: 'pending' | 'confirmed'; at: string }
export type Ledger = {
  read(): Promise<Delivery | null>
  set(value: Delivery): Promise<void>
}
export async function notifyOwner(
  health: Health,
  ledger: Ledger,
  env: Record<string, string | undefined>,
  transport: typeof fetch,
) {
  const previous = await ledger.read()
  if (previous?.status === 'pending') throw Error('Pending delivery needs review')
  if (JSON.stringify(previous?.codes ?? []) === JSON.stringify(health.codes)) return 'unchanged'
  const bot = privateTelegram(
    { token: env.MONITOR_BOT_TOKEN, chat: env.MONITOR_CHAT_ID },
    transport,
  )
  await bot.check()
  const text = [
    'SeaLife и Seal Rescue · ' + health.at.slice(0, 16).replace('T', ' ') + ' UTC',
    ...(health.alerts.length ? health.alerts : ['Проверки снова проходят.']),
  ].join('\n')
  // Durable intent before sending. Never retry a timeout without operator reconciliation.
  const next = { at: health.at, codes: health.codes }
  await ledger.set({ ...next, status: 'pending' })
  await bot.send(text)
  await ledger.set({ ...next, status: 'confirmed' })
  return 'sent'
}

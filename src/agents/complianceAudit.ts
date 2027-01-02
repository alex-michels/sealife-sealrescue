import { execFile } from 'node:child_process'
import { basename } from 'node:path'
import { z } from 'zod'
import type { Page } from 'playwright'
import { AgentCMSClient, AgentError } from './cmsClient'
import { downloadAuditDocument, launchSourceBrowser } from './sourceFetcher'
import { sourceURL } from './sourcePolicy'
import { digestAuthority, inspectPublicPage } from './complianceInspect'
import {
  auditPages,
  authorities,
  complianceReport,
  complianceHistory,
  type ComplianceHistory,
  coverage,
  dependencySchema,
  halfMonth,
  pageAdvice,
  type ComplianceReport,
  type DependencyCounts,
} from './complianceReport'

export function parseNpmReport(raw: string, exit: number): DependencyCounts | null {
  try {
    if (exit !== 0 && exit !== 1) return null
    const schema = z.object({
      auditReportVersion: z.literal(2),
      metadata: z.object({
        vulnerabilities: dependencySchema.extend({ total: z.number().int().nonnegative() }),
      }),
    })
    const { total, ...counts } = schema.parse(JSON.parse(raw)).metadata.vulnerabilities
    if (
      (exit === 0) !== (total === 0) ||
      Object.values(counts).reduce((sum, n) => sum + n, 0) !== total
    )
      return null
    return counts
  } catch {
    return null
  }
}

// Use the npm CLI that started the package script. No shell, installation, fix or lifecycle.
export async function auditLockfile(): Promise<DependencyCounts | null> {
  const npm = process.env.npm_execpath
  if (!npm || basename(npm) !== 'npm-cli.js') return null
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [
        npm,
        'audit',
        '--json',
        '--omit=dev',
        '--ignore-scripts',
        '--package-lock-only',
        '--registry=https://registry.npmjs.org/',
        '--fetch-retries=1',
        '--fetch-timeout=20000',
      ],
      {
        timeout: 65_000,
        maxBuffer: 4_000_000,
        encoding: 'utf8',
        windowsHide: true,
        env: {
          NODE_ENV: 'production',
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          USERPROFILE: process.env.USERPROFILE,
          SYSTEMROOT: process.env.SYSTEMROOT,
          TEMP: process.env.TEMP,
          NODE_USE_SYSTEM_CA: process.env.NODE_USE_SYSTEM_CA,
        },
      },
      (err, stdout) => resolve(parseNpmReport(stdout, err ? Number(err.code) : 0)),
    )
  })
}

export async function scanCompliance(
  page: Page,
  download = downloadAuditDocument,
  dependencies = auditLockfile,
): Promise<ComplianceReport> {
  const startedAt = new Date().toISOString()
  const sources: ComplianceReport['sources'] = []
  const pages: ComplianceReport['pages'] = []
  for (const rule of authorities) {
    let digest: string | null = null
    try {
      const doc = await download(sourceURL(rule.url))
      digest = await digestAuthority(page, rule, doc.html)
    } catch {
      /* Missing evidence stays explicitly unknown. */
    }
    sources.push({ url: rule.url, digest })
  }
  for (const target of auditPages) {
    try {
      const doc = await download(sourceURL(target.url))
      pages.push({ url: target.url, issues: await inspectPublicPage(page, target, doc) })
    } catch {
      pages.push({ url: target.url, issues: ['unavailable'] })
    }
  }
  const rows = { sources, pages, dependencies: await dependencies().catch(() => null) }
  return complianceReport.parse({
    version: 2,
    startedAt,
    checkedAt: new Date().toISOString(),
    ...rows,
    complete: coverage(rows),
  })
}

export async function collectCompliance() {
  const browser = await launchSourceBrowser()
  try {
    const context = await browser.newContext({
      javaScriptEnabled: false,
      serviceWorkers: 'block',
      acceptDownloads: false,
    })
    await context.route('**/*', (r) => r.abort())
    return await scanCompliance(await context.newPage())
  } finally {
    await browser.close()
  }
}

const advice = [
  'Проверить карту данных и описание обработки в политике конфиденциальности.',
  'Сверить процедуру обращений и премодерации с применимыми обязанностями.',
  'Проверить видимость происхождения материалов и редакционный контроль.',
  'Сверить данные поставщика в правовой информации.',
  'Проверить назначение ответственного редактора и публикацию его реквизитов.',
  'Перепроверить назначение хранилищ, отказ и отзыв согласия.',
  'Сопоставить затронутые версии Next.js с зафиксированной версией.',
  'Сопоставить уведомления Payload с версиями серверных пакетов проекта.',
  'Сравнить установленную версию Node.js с исправленными выпусками.',
  'Сверить новые разъяснения Комиссии с редакционными метками и применимыми сроками.',
  'Проверить применимость требований к доступности и исключения для услуг микропредприятия.',
] as const satisfies { readonly length: typeof authorities.length } & readonly string[]

export function summary(data: ComplianceHistory, prior?: ComplianceHistory) {
  const report = complianceHistory.parse(data)
  // V2 extends each fixed inventory. Report the exact gaps when reusing an old slot.
  const uncheckedSources = authorities.slice(report.sources.length).map((rule) => rule.url)
  const uncheckedPages = auditPages.slice(report.pages.length).map((target) => target.url)
  return {
    version: report.version,
    checkedAt: report.checkedAt,
    uncheckedSources,
    uncheckedPages,
    coverage:
      report.complete && !uncheckedPages.length && !uncheckedSources.length
        ? 'complete'
        : 'partial',
    review:
      'Требуется проверка человеком. Изменение страницы источника само по себе не подтверждает изменение обязанностей. До решения редактора или юриста ничего не снимать.',
    sources: report.sources.map(({ url, digest }, i) => {
      const previous = prior?.sources.find((source) => source.url === url)?.digest
      const status = !digest
        ? 'unknown'
        : !previous
          ? 'baseline'
          : digest === previous
            ? 'unchanged'
            : 'changed'
      return {
        url,
        name: authorities[i].label,
        status,
        confidence: digest ? 'high' : 'low',
        action: status === 'unknown' ? 'Перепроверить первоисточник вручную.' : advice[i],
      }
    }),
    findings: report.pages.flatMap(({ url, issues }) =>
      issues.map((issue) => ({
        url,
        issue,
        advice: pageAdvice[issue],
        confidence: issue === 'unavailable' ? 'low' : 'medium',
      })),
    ),
    dependencies: report.dependencies,
    dependencyAction: report.dependencies
      ? Object.values(report.dependencies).some((n) => n > 0)
        ? 'Разобрать предупреждения npm и проверить обновление в отдельном PR.'
        : 'Проверить применимость бюллетеней к окружению.'
      : 'Повторить npm audit для рабочих пакетов.',
  }
}

// A lost response must not trigger a second create. The database enforces slot uniqueness.
export async function recordCompliance(
  client: AgentCMSClient,
  workerId: string,
  collect = collectCompliance,
) {
  if (!/^[1-9]\d*$/.test(workerId) || String(await client.authenticate()) !== workerId)
    throw new AgentError('compliance_identity')
  const latest = z.object({
    docs: z.array(z.object({ id: z.int().positive(), logs: complianceHistory })).max(1),
  })
  const result = latest.safeParse(
    await client.request(
      '/api/agent-runs?where%5BagentName%5D%5Bequals%5D=compliance&sort=-id&limit=1&depth=0',
    ),
  )
  if (!result.success) throw new AgentError('compliance_history')
  const last = result.data.docs[0]
  if (last && halfMonth(last.logs.checkedAt) === halfMonth(new Date().toISOString())) {
    return { id: last.id, reused: true, ...summary(last.logs) }
  }
  const logs = complianceReport.parse(await collect())
  const id = await client.create('agent-runs', {
    agentName: 'compliance',
    logs,
    status: logs.complete ? 'success' : 'failed',
  })
  return { id, reused: false, ...summary(logs, last?.logs) }
}

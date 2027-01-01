import { lstat, readFile, realpath } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { z } from 'zod'
import { siteIds } from '../site/config'
import { locales } from '../i18n/config'

export const labels = siteIds.flatMap((site) =>
  locales.flatMap((lang) => ['home', 'detail'].map((view) => [site, lang, view].join('-'))),
)
const stamp = z.string().regex(/^[a-f0-9]{40}$/)
const receipt = z.object({
  headSha: stamp,
  headBranch: z.literal('main'),
  event: z.literal('push'),
  workflowName: z.literal('Test'),
  createdAt: z.iso.datetime(),
  status: z.literal('completed'),
  conclusion: z.string(),
})
const score = z.int().min(0).max(100)
const nonnegative = z.number().finite().nonnegative()
const metric = z.strictObject({
  performance: score,
  accessibility: score,
  lcpMs: nonnegative,
  cls: nonnegative,
  inpMs: nonnegative,
})
const metrics = ['performance', 'accessibility', 'lcpMs', 'cls', 'inpMs'] as const
const report = z.object({
  label: z.string(),
  samples: z.array(metric).length(3),
  median: metric,
  failures: z.array(z.string()),
})

export interface PerformanceSummary {
  routes: number
  failures: number
  ciFailed: boolean
  measuredAt: string
}
export async function inspectReports(
  sha: string,
  read: (name: string) => Promise<unknown>,
  now = Date.now(),
): Promise<PerformanceSummary> {
  const run = receipt.parse(await read('run.json'))
  const age = now - Date.parse(run.createdAt)
  if (run.headSha !== stamp.parse(sha) || !Number.isFinite(age) || age < 0)
    throw Error('Missing current release measurements')
  return {
    ...(await inspectMetrics(read)),
    ciFailed: run.conclusion !== 'success',
    measuredAt: run.createdAt,
  }
}

export async function inspectMetrics(read: (name: string) => Promise<unknown>) {
  let failures = 0
  for (const label of labels) {
    const row = report.parse(await read(label + '/results.json'))
    if (
      row.label !== label ||
      metrics.some(
        (key) => row.median[key] !== row.samples.map((m) => m[key]).sort((a, b) => a - b)[1],
      )
    ) {
      throw Error('Inconsistent Lighthouse report')
    }
    const m = row.median
    if (
      row.failures.length ||
      m.performance < 90 ||
      m.accessibility < 95 ||
      m.lcpMs > 2500 ||
      m.cls > 0.1 ||
      m.inpMs > 200
    )
      failures++
  }
  return { routes: labels.length, failures }
}

// Read only named JSON files, never execute a report or expose the Lighthouse HTML/body.
export async function releaseReports(dir: string, sha: string) {
  const root = await realpath(dir)
  return inspectReports(sha, async (file) => {
    const full = join(root, file)
    const attrs = await lstat(full)
    if (!attrs.isFile() || attrs.size > 65536 || (await realpath(full)) !== resolve(full))
      throw Error('Unexpected artifact')
    const parsed: unknown = JSON.parse(await readFile(full, 'utf8'))
    return parsed
  })
}

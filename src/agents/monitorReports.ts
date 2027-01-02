import { lstat, readFile, realpath } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { z } from 'zod'
import { siteIds } from '../site/config'
import { locales } from '../i18n/config'

export const labels = siteIds.flatMap((site) =>
  locales.flatMap((lang) => ['home', 'detail'].map((view) => [site, lang, view].join('-'))),
)
const stamp = z.string().regex(/^[a-f0-9]{40}$/)
const identity = z.object({
  headSha: stamp,
  databaseId: z.int().positive(),
  attempt: z.int().positive(),
})

// Keep local results useful for debugging without mistaking them for measurements from CI.
export function workflowIdentity(env: Record<string, string | undefined>) {
  if (env.GITHUB_ACTIONS !== 'true') return null
  return identity.parse({
    headSha: env.GITHUB_SHA,
    databaseId: Number(env.GITHUB_RUN_ID),
    attempt: Number(env.GITHUB_RUN_ATTEMPT),
  })
}

const receipt = identity.extend({
  headBranch: z.literal('main'),
  event: z.literal('push'),
  workflowName: z.literal('Test'),
  createdAt: z.iso.datetime(),
  status: z.literal('completed'),
  conclusion: z.string().min(1),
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
  source: identity,
  label: z.string(),
  samples: z.array(metric).length(3),
  median: metric,
  failures: z.array(z.string()),
})

export interface PerformanceSummary {
  routes: number
  failures: number | null
  ciFailed: boolean
  measuredAt: string | null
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
  const ciFailed = run.conclusion !== 'success'
  try {
    return { ...(await inspectMetrics(read, run)), ciFailed, measuredAt: run.createdAt }
  } catch (error) {
    // Failed runs can stop before Lighthouse or leave only a subset of the eight files.
    // Preserve the independently validated CI result without inventing performance numbers.
    if (!ciFailed) throw error
    return { routes: 0, failures: null, ciFailed, measuredAt: null }
  }
}

async function inspectMetrics(
  read: (name: string) => Promise<unknown>,
  run: z.infer<typeof identity>,
) {
  let failures = 0
  for (const label of labels) {
    const row = report.parse(await read(label + '/results.json'))
    if (
      row.label !== label ||
      row.source.headSha !== run.headSha ||
      row.source.databaseId !== run.databaseId ||
      row.source.attempt !== run.attempt ||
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

export const budgets = {
  performance: 90,
  accessibility: 95,
  lcpMs: 2500,
  cls: 0.1,
  inpMs: 200,
} as const

export type Sample = Record<keyof typeof budgets, number>

function metric(name: string, value: unknown, max = Infinity) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max) {
    throw new Error('Missing or invalid metric: ' + name)
  }
  return value
}

type LighthouseResult = {
  categories: Record<string, { score: number | null }>
  audits: Record<string, { numericValue?: number }>
}

export function sample(result: LighthouseResult, inpMs: number): Sample {
  const { categories, audits } = result
  return {
    performance: Math.round(metric('performance', categories.performance?.score, 1) * 100),
    accessibility: Math.round(metric('accessibility', categories.accessibility?.score, 1) * 100),
    lcpMs: metric('LCP', audits['largest-contentful-paint']?.numericValue),
    cls: metric('CLS', audits['cumulative-layout-shift']?.numericValue),
    inpMs: metric('INP', inpMs),
  }
}

// Never average across routes or languages. Keep a single slow sample in the report.
export function assess(samples: Sample[]) {
  if (samples.length !== 3) throw new Error('Expected three complete samples')
  const failures: string[] = []
  const median = {} as Sample
  for (const key of Object.keys(budgets) as (keyof Sample)[]) {
    const value = samples.map((s) => metric(key, s[key])).sort((a, b) => a - b)[1]
    median[key] = value
    const limit = budgets[key]
    const score = key === 'performance' || key === 'accessibility'
    if (score ? value < limit : value > limit) {
      failures.push(`${key}: ${value} (expected ${score ? '>=' : '<='} ${limit})`)
    }
  }
  return { median, failures }
}

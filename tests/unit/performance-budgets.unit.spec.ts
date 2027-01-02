import { describe, expect, it } from 'vitest'
import { assess, budgets, sample } from '../performance/budgets'

const lhr = {
  categories: { performance: { score: 0.9 }, accessibility: { score: 0.95 } },
  audits: {
    'largest-contentful-paint': { numericValue: 2500 },
    'cumulative-layout-shift': { numericValue: 0.1 },
    'total-blocking-time': { numericValue: 0 },
  },
}

describe('QA-36 route budgets', () => {
  it('accepts inclusive limits and records the actual interaction time', () => {
    const row = sample(lhr, 200)
    expect(row).toEqual(budgets)
    expect(assess([row, row, row])).toEqual({ median: budgets, failures: [] })
  })
  it('uses a numeric median for each metric and reports every breached budget', () => {
    const slow = { performance: 89, accessibility: 94, lcpMs: 2501, cls: 0.101, inpMs: 201 }
    const worst = { performance: 9, accessibility: 8, lcpMs: 12000, cls: 1, inpMs: 1000 }
    const bad = assess([slow, budgets, worst])
    expect(bad.median).toEqual(slow)
    expect(bad.failures).toHaveLength(5)
    expect(assess([budgets, worst, budgets]).failures).toHaveLength(0)
  })
  it('fails on incomplete data, including absent INP even if blocking time was zero', () => {
    expect(() => assess([budgets, budgets])).toThrow()
    expect(() => sample(lhr, NaN)).toThrow('INP')
    expect(() => sample({ ...lhr, audits: {} }, 12)).toThrow('LCP')
    expect(() => sample({ ...lhr, categories: { performance: { score: null } } }, 12)).toThrow(
      'performance',
    )
    expect(() => assess([budgets, budgets, { ...budgets, cls: -1 }])).toThrow('cls')
  })
})

import {
  auditPages,
  authorities,
  type ComplianceReport,
  type ComplianceHistory,
} from '../../src/agents/complianceReport'

export const counts = { info: 0, low: 0, moderate: 0, high: 0, critical: 0 }
export function fixture(when = new Date().toISOString()): ComplianceReport {
  return {
    version: 2,
    startedAt: when,
    checkedAt: when,
    sources: authorities.map(({ url }) => ({ url, digest: 'b'.repeat(64) })),
    pages: auditPages.map(({ url }) => ({ url, issues: [] })),
    dependencies: counts,
    complete: true,
  }
}

export function historicalFixture(when?: string): ComplianceHistory {
  const report = fixture(when)
  return {
    ...report,
    version: 1,
    sources: report.sources.slice(0, 9),
    pages: report.pages.slice(0, 30),
  }
}

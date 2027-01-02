import { auditPages, authorities, type ComplianceReport } from '../../src/agents/complianceReport'

export const counts = { info: 0, low: 0, moderate: 0, high: 0, critical: 0 }
export function fixture(when = new Date().toISOString()): ComplianceReport {
  return {
    version: 1,
    startedAt: when,
    checkedAt: when,
    sources: authorities.map(({ url }) => ({ url, digest: 'b'.repeat(64) })),
    pages: auditPages.map(({ url }) => ({ url, issues: [] })),
    dependencies: counts,
    complete: true,
  }
}

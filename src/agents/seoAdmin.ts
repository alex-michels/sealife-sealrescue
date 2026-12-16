import type { Plugin } from 'payload'

// Register the dashboard without replacing the existing editorial navigation and views.
export const seoAdmin: Plugin = (config) => {
  const admin = (config.admin ??= {})
  const components = (admin.components ??= {})
  components.afterNavLinks = [
    ...(components.afterNavLinks ?? []),
    '/app/(payload)/admin/components/SeoAuditLink#SeoAuditLink',
  ]
  components.views = {
    ...components.views,
    seoAudit: {
      Component: '/app/(payload)/admin/components/SeoAuditView#SeoAuditView',
      path: '/seo-audit',
    },
  }
  return config
}

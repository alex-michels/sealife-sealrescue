import type { Plugin } from 'payload'

// Registration only. Each server view checks its own role policy before loading data.
export function staffView(key: string, slug: string, component: string): Plugin {
  return (config) => {
    const admin = (config.admin ??= {})
    const components = (admin.components ??= {})
    const path = '/app/(payload)/admin/components/' + component
    components.afterNavLinks = [
      ...(components.afterNavLinks ?? []),
      path + 'Link#' + component + 'Link',
    ]
    components.views = {
      ...components.views,
      [key]: { Component: path + 'View#' + component + 'View', path: `/${slug}` as const },
    }
    return config
  }
}

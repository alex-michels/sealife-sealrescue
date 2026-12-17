'use client'

import Link from 'next/link'
import { useAuth, useTranslation } from '@payloadcms/ui'

export function SeoAuditLink() {
  const { user } = useAuth()
  const { i18n } = useTranslation()
  if (!user || !['admin', 'editor'].includes(user.role)) return null
  return (
    <Link className="nav__link" href="/admin/seo-audit">
      {i18n.language === 'ru' ? 'SEO-аудит' : 'SEO audit'}
    </Link>
  )
}

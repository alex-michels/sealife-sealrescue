'use client'

import { useAuth, useTranslation } from '@payloadcms/ui'
import Link from 'next/link'

export function ModerationLink() {
  const { user } = useAuth()
  const { i18n } = useTranslation()
  if (!user || !['admin', 'editor'].includes(user.role)) return null
  return (
    <Link className="nav__link" href="/admin/moderation" prefetch={false}>
      {i18n.language === 'ru' ? 'Модерация' : 'Moderation'}
    </Link>
  )
}

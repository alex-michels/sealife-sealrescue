'use client'

import Link from 'next/link'
import { useAuth, useTranslation } from '@payloadcms/ui'

export function TranslationsLink() {
  const { user } = useAuth()
  const { i18n } = useTranslation()
  if (!user || !['admin', 'editor', 'translator'].includes(user.role)) return null
  return (
    <Link href="/admin/translations" className="nav__link" prefetch={false}>
      {i18n.language === 'ru' ? 'Переводы' : 'Translations'}
    </Link>
  )
}

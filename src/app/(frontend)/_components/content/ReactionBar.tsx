import { getPayload } from 'payload'
import config from '@payload-config'
import { reactionEmojis, reactionKey, type ReactionEmoji } from '@/content/reactions'
import type { Locale } from '@/i18n/config'
import { Reactions } from './Reactions'

/** Counts are shared between translations. A missing row means zero, a failed read does not. */
async function readCounts(contentId: number) {
  try {
    const payload = await getPayload({ config })
    const { docs } = await payload.find({
      collection: 'reactions',
      where: { key: { equals: reactionKey(contentId) }, emoji: { in: [...reactionEmojis] } },
      select: { emoji: true, count: true },
      depth: 0,
      overrideAccess: false,
      limit: reactionEmojis.length,
    })
    const counts: Partial<Record<ReactionEmoji, number>> = {}
    for (const emoji of reactionEmojis) {
      const row = docs.find((item) => item.emoji === emoji)
      if (!row) continue
      if (typeof row.count !== 'number' || !Number.isSafeInteger(row.count) || row.count < 0)
        return null
      counts[emoji] = row.count
    }
    return counts
  } catch {
    return null
  }
}

export async function ReactionBar({ contentId, locale }: { contentId: number; locale: Locale }) {
  const counts = await readCounts(contentId)
  if (!counts)
    return (
      <p role="status" className="mt-6 rounded-card bg-surface-info p-4 text-sm">
        {locale === 'ru'
          ? 'Реакции уплыли. Попробуйте обновить страницу позже.'
          : 'Reactions swam away. Try reloading the page later.'}
      </p>
    )
  return <Reactions key={contentId} contentId={contentId} locale={locale} initialCounts={counts} />
}

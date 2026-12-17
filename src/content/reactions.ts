/** M1-T12. Identical keys and counters for both translations of a feed item. */
export const reactionEmojis = ['🦭', '❤️', '😂', '😭'] as const
export type ReactionEmoji = (typeof reactionEmojis)[number]

export function reactionKey(contentId: number) {
  return `content:${contentId}`
}

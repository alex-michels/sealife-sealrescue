import { cookies } from 'next/headers'
import { getPayload } from 'payload'
import config from '@payload-config'
import type { Quiz } from '../payload-types'
import type { Locale } from '../i18n/config'
import { isPreview } from '../preview/state'
import { issueRound, player, playerCookie, quizScope } from './quizRound'
import { readStandings, type QuizRow } from './quizStandings'

export type { QuizRow }
export type QuizBoard = {
  top: QuizRow[]
  mine: QuizRow | null
  total: number
  endsAt: string
  round: string
  error: 'unavailable' | 'stale' | 'limited' | 'incomplete' | null
}

export async function loadQuizBoard(
  quiz: Quiz,
  locale: Locale,
  query: Record<string, string | string[] | undefined>,
): Promise<QuizBoard | null> {
  const scope = quizScope(quiz, locale)
  if (!scope || (await isPreview())) return null
  const base = { total: scope.questions.length, endsAt: scope.endsAt }
  try {
    const identity = player(scope, (await cookies()).get(playerCookie)?.value)
    const board = await readStandings(await getPayload({ config }), scope, identity?.key)
    const rank = query.rank
    return {
      ...base,
      ...board,
      round: issueRound(scope),
      error:
        rank === 'stale' || rank === 'limited' || rank === 'incomplete' || rank === 'unavailable'
          ? rank
          : null,
    }
  } catch {
    // A missing migration or an unavailable board must never take down practice mode.
    return { ...base, top: [], mine: null, round: '', error: 'unavailable' }
  }
}

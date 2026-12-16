// Daily objectives are side challenges. They never multiply the ranked catch score.
// Freeze the UTC day at the start of the round, even if the player pauses over midnight.
const tasks = [
  ['points', [20, 45, 70]],
  ['variety', [5, 8, 11]],
  ['chain', [3, 6, 10]],
  ['sprint', [5, 10, 16]],
  ['shoal', [6, 12, 20]],
]
export const SPRINT_MS = 20000
export const CHAIN_MS = 2000

export function dailyHunt(now) {
  const day = Math.floor(now / 86400000)
  const [key, goals] = tasks[day % tasks.length]
  return { key, goals, expires: (day + 1) * 86400000 }
}

export function newHunt(now) {
  return {
    task: dailyHunt(now),
    score: 0,
    splits: [0, 0, 0, 0, 0, 0],
    timeline: [],
    last: -Infinity,
    chain: 0,
    longest: 0,
    kinds: new Set(),
    sprint: 0,
    shoal: 0,
    progress: 0,
    medals: 0,
  }
}

export function recordCatch(hunt, species, elapsed) {
  const points = species.points || 1
  hunt.score += points
  hunt.splits[Math.min(5, Math.floor(elapsed / 10000))] += points
  hunt.timeline.push({ elapsed, score: hunt.score })
  hunt.kinds.add(species.name)
  hunt.chain = elapsed - hunt.last <= CHAIN_MS ? hunt.chain + 1 : 1
  hunt.last = elapsed
  hunt.longest = Math.max(hunt.longest, hunt.chain)
  if (elapsed < SPRINT_MS) hunt.sprint++
  if (species.variant === 'round') hunt.shoal++
  hunt.progress = {
    points: hunt.score,
    variety: hunt.kinds.size,
    chain: hunt.longest,
    sprint: hunt.sprint,
    shoal: hunt.shoal,
  }[hunt.task.key]
  hunt.medals = hunt.task.goals.filter((n) => hunt.progress >= n).length
  return points
}

// A shared result is a friendly target, never a submission or proof of a player's rank.
export function friendScore(value) {
  return /^(0|[1-9]\d{0,2})$/.test(value) && Number(value) <= 188 ? Number(value) : null
}

export function nextTarget(rows, score, alias, rank = Infinity) {
  let target = null
  for (const row of rows) {
    if (row.alias === alias || row.score < score || row.score >= 188 || row.rank >= rank) continue
    if (
      !target ||
      row.score < target.score ||
      (row.score === target.score && row.rank > target.rank)
    )
      target = row
  }
  return target
}

// All catch windows use integer milliseconds derived from the fixed simulation tick.
// Repeatedly subtracting 1000/60 can turn the same 120-frame gap into a miss.
export const elapsedAt = (tick) => Math.round((tick * 1000) / 60)

// Weekly crests are derived from the confirmed best. They give no competitive advantage.
export const levels = [0, 10, 25, 50, 80, 110]
export function levelFor(best) {
  return levels.filter((n) => n <= (best ?? 0)).length - 1
}

export function chaseGoal(score) {
  // A shared maximum is a match challenge, never a request to score 189.
  return Math.min(188, score + 1)
}

export function raceTarget(selected, standings, tabBest) {
  if (selected) return selected
  const best = Math.max(standings?.personalBest ?? 0, tabBest ?? 0)
  const rival = standings?.rival
  const player =
    rival && rival.score >= best && rival.score < 188
      ? rival
      : standings?.rival === null
        ? null
        : nextTarget(standings?.top ?? [], best, standings?.player?.alias, standings?.rank)
  const level = levelFor(best) + 1
  // Prefer a nearby milestone to an overwhelming jump on a sparse board.
  if (player && (!levels[level] || player.score < levels[level])) {
    return { kind: 'rival', player, goal: chaseGoal(player.score) }
  }
  if (levels[level]) return { kind: 'level', level, goal: levels[level] }
  return { kind: 'personal', goal: chaseGoal(best) }
}

// The only replay data is the best finished round in this tab. The cursor moves
// once per catch in the previous round, independent of render rate and pauses.
export function paceAgainst(timeline) {
  let index = 0
  return (elapsed) => {
    while (index < timeline.length && timeline[index].elapsed <= elapsed) index++
    return index ? timeline[index - 1].score : 0
  }
}

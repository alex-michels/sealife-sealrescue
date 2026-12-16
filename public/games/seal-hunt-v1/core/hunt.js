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

export function nextTarget(rows, score, alias) {
  let target = null
  for (const row of rows) {
    if (row.alias === alias || row.score < score || row.score >= 188) continue
    if (!target || row.score < target.score) target = row
  }
  return target
}

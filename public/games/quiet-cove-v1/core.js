/** Quiet Cove. Times are whole active seconds, costs are fictional game units. */
export const projects = [
  { id: 'path', cost: [8, 40, 100] },
  { id: 'lookout', cost: [12, 48, 96] },
  { id: 'sign', cost: [16, 44, 108] },
]
export const goal = projects.reduce((total, item) => total + item.cost.length, 0)
export function initial() {
  return { elapsed: 0, quiet: 8, visitors: 0, levels: [0, 0, 0], sinceArrival: 0, paused: false }
}
export const capacity = (s) => s.levels.reduce((sum, level) => sum + level, 0)
export const won = (s) => s.visitors === goal
export const ebb = (s) => s.elapsed % 40 < 20
export const perSecond = (s) => 1 + s.levels[0] + (ebb(s) ? s.levels[2] : 0)
export const arrivalTime = (s) => 12 - 2 * s.levels[1]
export const tapValue = (s) => 1 + s.levels[2]
export const price = (s, i) => projects[i]?.cost[s.levels[i]] ?? null
export const canBuild = (s, i) =>
  !s.paused && !won(s) && price(s, i) !== null && s.quiet >= price(s, i)

export function build(s, i) {
  if (!canBuild(s, i)) return s
  const levels = s.levels.slice()
  levels[i]++
  return { ...s, levels, quiet: s.quiet - price(s, i) }
}

export function help(s) {
  return s.paused || won(s) ? s : { ...s, quiet: Math.min(999, s.quiet + tapValue(s)) }
}

export function tick(s) {
  if (s.paused || won(s)) return s
  const waiting = s.visitors < capacity(s)
  const arrived = waiting && s.sinceArrival + 1 >= arrivalTime(s)
  return {
    ...s,
    elapsed: s.elapsed + 1,
    quiet: Math.min(999, s.quiet + perSecond(s)),
    sinceArrival: waiting && !arrived ? s.sinceArrival + 1 : 0,
    visitors: s.visitors + Number(arrived),
  }
}

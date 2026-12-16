import { describe, expect, it } from 'vitest'
import {
  chaseGoal,
  elapsedAt,
  levels,
  levelFor,
  raceTarget,
  newHunt,
  recordCatch,
  paceAgainst,
} from '../../public/games/seal-hunt-v1/core/hunt.js'
import { stepSeal } from '../../public/games/seal-hunt-v1/core/sim.js'

const prey = { name: 'herring' }
describe('SH-17 · race and replay', () => {
  it('uses the server neighbor beyond page one and respects an explicit challenge', () => {
    const rival = { score: 39, alias: 'ahead', rank: 59 }
    const board = {
      personalBest: 38,
      rank: 60,
      top: [{ score: 105, alias: 'top', rank: 1 }],
      rival,
    }
    expect(raceTarget(null, board, null)).toEqual({ kind: 'rival', player: rival, goal: 40 })
    const selected = { kind: 'friend', goal: 87 }
    expect(raceTarget(selected, board, 0)).toEqual(selected)
    expect(raceTarget(null, { ...board, rival: null }, 0)).toEqual({
      kind: 'level',
      level: 3,
      goal: 50,
    })
    expect(raceTarget(null, null, null)).toEqual({ kind: 'level', level: 1, goal: 10 })
  })
  it('keeps targets reachable, even when tied at the top or sent the maximum', () => {
    const board = { personalBest: 38, rank: 1, top: [{ score: 38, alias: 'behind', rank: 2 }] }
    expect(raceTarget(null, board, null).kind).toBe('level')
    expect(raceTarget(null, { ...board, rival: null, personalBest: 188 }, null)).toEqual({
      kind: 'personal',
      goal: 188,
    })
    expect(chaseGoal(188)).toBe(188)
    expect(chaseGoal(0)).toBe(1)
    expect(levelFor(null)).toBe(0)
    levels.forEach((value, i) => {
      expect(levelFor(value)).toBe(i)
      if (i) expect(levelFor(value - 1)).toBe(i - 1)
    })
  })
  it('measures six splits including the very last tick, and replays catches at their actual times', () => {
    const hunt = newHunt(Date.UTC(2027, 0, 5))
    recordCatch(hunt, prey, elapsedAt(599))
    recordCatch(hunt, prey, elapsedAt(600))
    recordCatch(hunt, { ...prey, points: 5 }, elapsedAt(1200))
    recordCatch(hunt, prey, elapsedAt(3600))
    expect(hunt.splits).toEqual([1, 1, 5, 0, 0, 1])
    expect(hunt.sprint).toBe(2)
    const pace = paceAgainst(hunt.timeline)
    expect([0, 9983, 10000, 19999, 20000, 21000, 59999, 60000].map(pace)).toEqual([
      0, 1, 2, 2, 7, 7, 7, 8,
    ])
    expect(paceAgainst([])(60000)).toBe(0)
  })
  it('makes every 120-tick catch window exactly two seconds', () => {
    const gaps = new Set(Array.from({ length: 3481 }, (_, i) => elapsedAt(i + 120) - elapsedAt(i)))
    expect([...gaps]).toEqual([2000])
    expect(elapsedAt(3600)).toBe(60000)
  })
  it('glides briefly after release and can turn away from a wall immediately', () => {
    const seal = { x: 200, y: 200, r: 30, vx: 320, vy: 0, accel: 2400, maxSpeed: 320, buffT: 0 }
    const world = { w: 540, h: 960 }
    const controls = { kx: 0, ky: 0, active: false }
    for (let i = 0; i < 60; i++) stepSeal(seal, controls, 1 / 60, world)
    expect(seal.x - 200).toBeGreaterThan(50)
    expect(seal.x - 200).toBeLessThan(90)
    Object.assign(seal, { x: 510, vx: 320 })
    stepSeal(seal, { ...controls, kx: 1 }, 1 / 60, world)
    expect(seal.vx).toBe(0)
    stepSeal(seal, { ...controls, kx: -1 }, 1 / 60, world)
    expect(seal.x).toBeLessThan(510)
  })
})

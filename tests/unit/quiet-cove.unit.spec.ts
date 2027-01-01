import { it, expect, describe } from 'vitest'
import {
  build,
  canBuild,
  capacity,
  ebb,
  goal,
  help,
  initial,
  perSecond,
  price,
  tick,
  won,
  arrivalTime,
  tapValue,
  type Cove,
} from '../../public/games/quiet-cove-v1/core.js'

function wait(s: Cove, steps: number) {
  for (let i = 0; i < steps; i++) s = tick(s)
  return s
}

describe('M4-T05 · Quiet Cove', () => {
  it('starts in a fresh bay, keeps idle time bounded and never adds guests without room', () => {
    const fresh = initial()
    expect(wait(fresh, 2000)).toEqual({ ...fresh, elapsed: 2000, quiet: 999 })
    expect(fresh.quiet).toBe(8)
    expect(build(fresh, 1)).toBe(fresh)
    expect(build(fresh, 3)).toBe(fresh)
    const first = build(fresh, 0)
    expect(first.quiet).toBe(0)
    expect(perSecond(first)).toBe(2)
    expect(wait(first, 11).visitors).toBe(0)
    expect(wait(first, 12).visitors).toBe(1)
    expect(wait(first, 100).visitors).toBe(1)
    expect(wait(first, 100).sinceArrival).toBe(0)
  })
  it('keeps three upgrade paths distinct, transitions with the tide and freezes a paused session', () => {
    const sign = build({ ...initial(), quiet: 32 }, 2)
    expect(ebb(wait(sign, 19))).toBe(true)
    const flood = wait(sign, 20)
    expect(ebb(flood)).toBe(false)
    expect(perSecond(flood)).toBe(1)
    expect(ebb(wait(flood, 20))).toBe(true)
    expect(tapValue(flood)).toBe(2)
    const tower = build(flood, 1)
    expect(arrivalTime(tower)).toBe(10)
    const pause = { ...tower, paused: true }
    expect(help(pause)).toBe(pause)
    expect(build(pause, 0)).toBe(pause)
    expect(wait(pause, 2000)).toBe(pause)
    expect(help(flood).quiet).toBe(flood.quiet + 2)
  })
  it('can finish with no tapping, irrespective of which route the player upgrades first', () => {
    for (const order of [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 1, 0],
      [2, 0, 1],
    ]) {
      let s = initial()
      for (let i = 0; i < 600 && !won(s); i++) {
        const index = order.find((k) => price(s, k) !== null)
        if (index !== undefined && canBuild(s, index)) s = build(s, index)
        s = tick(s)
        expect(s.visitors).toBeLessThanOrEqual(capacity(s))
        expect(s.quiet).toBeGreaterThanOrEqual(0)
      }
      expect(won(s)).toBe(true)
      expect(s.visitors).toBe(goal)
      expect(s.levels).toEqual([3, 3, 3])
      expect(help(s)).toBe(s)
      expect(tick(s)).toBe(s)
      expect(build(s, 1)).toBe(s)
    }
  })
})

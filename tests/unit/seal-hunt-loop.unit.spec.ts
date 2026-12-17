import { describe, expect, it, vi } from 'vitest'
import {
  CHAIN_MS,
  dailyHunt,
  friendScore,
  newHunt,
  nextTarget,
  recordCatch,
} from '../../public/games/seal-hunt-v1/core/hunt.js'
import { hindProfile, makeSeal, swimPose } from '../../public/games/seal-hunt-v1/entities/seal.js'

const herring = { name: 'herring', variant: 'slim' }
const sardine = { name: 'sardine', variant: 'round' }
const star = { name: 'lightning-star', variant: 'lightning', points: 5 }

describe('SH-15 · daily hunts', () => {
  it('rotates at UTC midnight while a paused round keeps its objective and play clock', () => {
    const midnight = Date.UTC(2027, 0, 6)
    const clock = vi.spyOn(Date, 'now').mockReturnValue(midnight - 1)
    try {
      const hunt = newHunt(Date.now())
      expect(hunt.task).toMatchObject({ key: 'sprint', expires: midnight })
      recordCatch(hunt, herring, 19_000)
      clock.mockReturnValue(midnight + 60_000)
      expect(dailyHunt(Date.now())).toMatchObject({ key: 'shoal', expires: midnight + 86_400_000 })
      recordCatch(hunt, star, 19_999)
      recordCatch(hunt, sardine, 20_000)
      expect(hunt.task.key).toBe('sprint')
      expect(hunt).toMatchObject({ score: 7, chain: 3, sprint: 2, progress: 2 })
    } finally {
      clock.mockRestore()
    }
  })

  it('awards all three medals at their thresholds without inflating the ranked score', () => {
    const hunt = newHunt(Date.UTC(2027, 0, 2))
    expect(hunt.task.key).toBe('points')
    for (let count = 1; count <= 65; count++) {
      expect(recordCatch(hunt, herring, count * 800)).toBe(1)
      expect(hunt.medals).toBe(count < 20 ? 0 : count < 45 ? 1 : 2)
    }
    expect(recordCatch(hunt, star, 54_000)).toBe(5)
    expect(hunt).toMatchObject({ medals: 3, progress: 70, score: 70, longest: 66 })
  })

  it('counts unique species for variety and every round fish for the shoal', () => {
    const variety = newHunt(Date.UTC(2027, 0, 3))
    const shoal = newHunt(Date.UTC(2027, 0, 6))
    for (const hunt of [variety, shoal]) {
      for (const fish of [sardine, sardine, { ...sardine, name: 'codling' }, herring, star]) {
        recordCatch(hunt, fish, 2000)
      }
      expect(hunt).toMatchObject({ score: 9, chain: 5, shoal: 3 })
    }
    expect(variety.progress).toBe(4)
    expect(shoal.progress).toBe(3)
    expect(newHunt(Date.UTC(2027, 0, 3)).kinds.size).toBe(0)
  })

  it('allows exactly two seconds between catches and keeps the best chain after a miss', () => {
    expect(CHAIN_MS).toBe(2000)
    const hunt = newHunt(Date.UTC(2027, 0, 4))
    for (const elapsed of [0, 2000, 4000, 6001]) recordCatch(hunt, herring, elapsed)
    expect(hunt).toMatchObject({ chain: 1, longest: 3, progress: 3, medals: 1, score: 4 })
  })
})

describe('SH-15 · friendly targets', () => {
  it('accepts only canonical, reachable integer scores from shared links', () => {
    expect(friendScore('0')).toBe(0)
    expect(friendScore('188')).toBe(188)
    for (const value of [null, '', '01', '-1', '+8', '1e2', '1.0', ' 4', '189', '9999']) {
      expect(friendScore(value)).toBeNull()
    }
  })

  it('targets a tie first, skips self, beaten rows and scores that cannot be overtaken', () => {
    const rows = [
      { alias: 'top', score: 188 },
      { alias: 'other', score: 31 },
      { alias: 'me', score: 30 },
      { alias: 'tied', score: 30 },
      { alias: 'lower', score: 27 },
    ]
    expect(nextTarget(rows, 30, 'me')).toBe(rows[3])
    expect(nextTarget(rows, 31, 'me')).toBe(rows[1])
    expect(nextTarget(rows, 32, 'me')).toBeNull()
    expect(nextTarget([], 0, 'me')).toBeNull()
  })
})

describe('SH-15 · seal swimming', () => {
  it('alternates which trailing foot fans out and lets the hips lead the stroke', () => {
    const first = swimPose(0, 1, 0)
    const reverse = swimPose(Math.PI, 1, 0)
    expect(first.left).toBeGreaterThan(first.right)
    expect(reverse.right).toBeCloseTo(first.left)
    expect(reverse.left).toBeCloseTo(first.right)
    expect(first.hip).toBeCloseTo(0)
    expect(first.yaw).toBeGreaterThan(0)
    const peak = swimPose(Math.PI / 2, 1, 0)
    expect(peak.hip).toBeGreaterThan(0)
    expect(peak.yaw).toBeLessThan(0)
    expect(peak.left).toBeCloseTo(peak.right)
    const glide = swimPose(0, 0, 0)
    expect(glide.left).toBe(glide.right)
    expect(glide.left).toBeLessThan(first.left)
    expect(glide.yaw).toBeCloseTo(swimPose(Math.PI, 0, 0).yaw)
  })

  it('SH-16 · five connected digits form a scalloped web with two longer outer toes', () => {
    for (const spread of [0.28, 0.44, 0.64, 1]) {
      for (const side of [-1, 1]) {
        const toes = hindProfile(spread, side)
        expect(toes).toHaveLength(5)
        // The seal faces +x. The longer outside toes point farther back.
        const outer = Math.max(toes[0].x, toes[4].x)
        for (const tip of toes.slice(1, 4)) expect(tip.x).toBeGreaterThan(outer)
        for (let i = 1; i < toes.length; i++) expect(toes[i].y).toBeGreaterThan(toes[i - 1].y)
        expect(toes[0].y).toBeGreaterThan(0)
      }
    }
  })

  it('SH-16 · the trailing web visibly opens, then the opposite foot takes over', () => {
    const span = (spread: number, side: number) => {
      const toes = hindProfile(spread, side)
      return toes[4].y - toes[0].y
    }
    const driving = swimPose(0, 1, 0)
    const reverse = swimPose(Math.PI, 1, 0)
    const glide = swimPose(0, 0, 0)
    expect(span(driving.left, -1)).toBeGreaterThan(span(driving.right, 1) * 1.65)
    expect(span(reverse.right, 1)).toBeGreaterThan(span(reverse.left, -1) * 1.65)
    // Keep webbing visible even at phone scale (390 CSS pixels over 540 world units).
    const radius = (30 * 390) / 540
    expect(span(glide.left, -1) * radius).toBeGreaterThan(6)
    expect(span(driving.left, -1) * radius).toBeGreaterThan(11)
  })

  it('eases into a glide after release or at a wall, without changing collision geometry', () => {
    const seal = makeSeal(() => [])
    const motion = { x: 120, y: 90, px: 115, py: 90, vx: 300, vy: 0, r: 30 }
    Object.assign(seal, motion)
    for (let i = 0; i < 30; i++) seal.swim(1 / 60, true)
    const driving = seal.effort
    expect(driving).toBeGreaterThan(0.9)
    seal.bite = 0.17
    seal.swim(1 / 60, false)
    expect(seal.effort).toBeGreaterThan(0)
    expect(seal.effort).toBeLessThan(driving)
    expect(seal).toMatchObject(motion)
    seal.px = seal.x
    for (let i = 0; i < 30; i++) seal.swim(1 / 60, true)
    expect(seal.effort).toBeLessThan(0.01)
    expect(seal.bite).toBe(0)
  })

  it('takes the short turn across ±π with bounded rotation and resets cleanly for replay', () => {
    const seal = makeSeal(() => [])
    const heading = Math.PI - 0.01
    Object.assign(seal, { angle: heading, vx: -100, vy: -50, bite: 0.17 })
    seal.swim(1 / 60, true)
    expect(seal.turn).toBeGreaterThan(0)
    expect(seal.angle + 2 * Math.PI - heading).toBeCloseTo(seal.turnRate / 60)
    seal.resetPose()
    expect(seal).toMatchObject({ angle: 0, turn: 0, phase: 0, effort: 0, bite: 0 })
  })
})

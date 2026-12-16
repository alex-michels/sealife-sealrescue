// SH-15 • Visuals only. All positions are in world units. The game clock drives
// lifetimes, so pausing freezes feedback and no effect consumes simulation RNG.
import { PALETTE } from '../core/theme.js'

const ink = PALETTE.water.floor
const ice = PALETTE.fish.lightning.spark
const foam = PALETTE.fish.teal.belly
const gold = PALETTE.fish.lightning.body
const TAU = Math.PI * 2
const LABEL_SECONDS = 0.62
const BUBBLE_SECONDS = 0.42

function drawTarget(ctx, world, seal, pointer) {
  // Indicate the reachable destination, including when dragging into the border.
  const x = Math.max(seal.r, Math.min(world.w - seal.r, pointer.x))
  const y = Math.max(seal.r, Math.min(world.h - seal.r, pointer.y))
  if (Math.hypot(x - seal.x, y - seal.y) < seal.r * 2) return
  ctx.beginPath()
  for (let i = 0; i < 4; i++) {
    const a = (i * TAU) / 4
    ctx.moveTo(x + 14 * Math.cos(a - 0.49), y + 14 * Math.sin(a - 0.49))
    ctx.arc(x, y, 14, a - 0.49, a + 0.49)
  }
  ctx.lineWidth = 5
  ctx.strokeStyle = ink
  ctx.stroke()
  ctx.lineWidth = 2.5
  ctx.strokeStyle = ice
  ctx.stroke()
}

function drawCatch(ctx, world, hit, reduced) {
  const progress = hit.age / LABEL_SECONDS
  const hasChain = hit.chain >= 3
  const bonus = hit.points > 1
  const color = bonus ? gold : PALETTE.brand.FOG

  // Six little splashes, leaving the seal and the centre of the catch clear.
  if (!reduced && progress < 0.4) {
    const t = progress / 0.4
    const inner = 15 + 29 * t
    const outer = inner + (1 - t) * 11
    ctx.globalAlpha = 1 - t
    ctx.strokeStyle = bonus ? gold : ice
    ctx.lineWidth = 3
    ctx.beginPath()
    for (let i = 0; i < 6; i++) {
      const a = ((i + 0.25) * TAU) / 6
      const dx = Math.cos(a)
      const dy = Math.sin(a)
      ctx.moveTo(hit.x + dx * inner, hit.y + dy * inner)
      ctx.lineTo(hit.x + dx * outer, hit.y + dy * outer)
    }
    ctx.stroke()
  }

  // Near the surface, put the label below the catch, clear of the HUD.
  const margin = hasChain ? 50 : 22
  const x = Math.max(margin, Math.min(world.w - margin, hit.x))
  const y = hit.y + (hit.y < 140 ? 1 : -1) * (49 + (reduced ? 0 : 20 * progress))
  ctx.save()
  ctx.translate(x, y)
  ctx.globalAlpha = reduced ? 1 : Math.min(1, (1 - progress) * 4)
  ctx.font = '900 24px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 5
  ctx.strokeStyle = ink
  ctx.fillStyle = color
  ctx.strokeText('+' + hit.points, hasChain ? -26 : 0, 0)
  ctx.fillText('+' + hit.points, hasChain ? -26 : 0, 0)
  if (hasChain) {
    // Keep streak length separate from the points earned. It is not a multiplier.
    ctx.fillStyle = ink
    ctx.beginPath()
    ctx.roundRect(-5, -12, 53, 24, 12)
    ctx.fill()
    ctx.fillStyle = gold
    ctx.beginPath()
    ctx.moveTo(6, -9)
    ctx.quadraticCurveTo(13, -5, 12, 0)
    ctx.lineTo(15, -3)
    ctx.bezierCurveTo(20, 10, 0, 12, 2, 1)
    ctx.quadraticCurveTo(9, -6, 6, -9)
    ctx.fill()
    ctx.font = '800 15px system-ui, sans-serif'
    ctx.fillText(String(hit.chain), 31, 0, 26)
  }
  ctx.restore()
}

export function createFeedback() {
  const hits = []
  const bubbles = []
  let distance = 0
  let phase = 0

  function reset() {
    hits.length = bubbles.length = distance = phase = 0
  }

  function catchAt(x, y, points, chain) {
    // Combine overlapping pickups into a single, accurate score pop.
    const last = hits[hits.length - 1]
    if (last && last.age < 0.15 && Math.abs(last.x - x) < 90 && Math.abs(last.y - y) < 36) {
      points += hits.pop().points
    }
    hits.push({ x, y, points, chain, age: 0 })
  }

  function draw(ctx, dt, world, seal, pointer, reduced) {
    if (reduced) bubbles.length = 0
    else if (dt > 0) {
      // Emit by distance travelled rather than by velocity; no wake at a wall.
      distance += Math.hypot(seal.x - seal.px, seal.y - seal.py)
      if (distance >= 18) {
        distance %= 18
        phase += 2.4
        const dx = Math.cos(seal.angle)
        const dy = Math.sin(seal.angle)
        const offset = Math.sin(phase) * 12
        bubbles.push({
          x: seal.x - 2 * seal.r * dx - offset * dy,
          y: seal.y - 2 * seal.r * dy + offset * dx,
          r: 3.2 + Math.cos(phase) * 1.5,
          age: 0,
        })
      }
    }
    if (!pointer.active && !bubbles.length && !hits.length) return
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, world.w, world.h)
    ctx.clip()
    ctx.lineCap = 'round'
    if (pointer.active) drawTarget(ctx, world, seal, pointer)
    ctx.lineWidth = 1.5
    ctx.strokeStyle = foam
    for (const b of bubbles) {
      b.age += dt
      ctx.globalAlpha = Math.max(0, 0.8 * (1 - b.age / BUBBLE_SECONDS))
      ctx.beginPath()
      ctx.arc(b.x, b.y - b.age * 44, b.r, 0, TAU)
      ctx.stroke()
    }
    for (const hit of hits) {
      drawCatch(ctx, world, hit, reduced)
      hit.age += dt
    }
    while (bubbles[0]?.age >= BUBBLE_SECONDS) bubbles.shift()
    while (hits[0]?.age >= LABEL_SECONDS) hits.shift()
    ctx.restore()
  }

  return { reset, catchAt, draw }
}

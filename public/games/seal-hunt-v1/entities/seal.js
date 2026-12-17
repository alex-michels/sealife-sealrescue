// Phoca vitulina, dorsal view. References and limits of the stylisation in docs/game-seal-hunter.md.
import { PALETTE } from '../core/theme.js'

const S = PALETTE.seal
const { sin, cos, PI, hypot, min, max } = Math
const clamp = (x, bound) => min(bound, max(-bound, x))
const angleDiff = (a) => Math.atan2(sin(a), cos(a))

// Only the visual pose uses these angles. Changing refresh rate or reducing motion never
// changes the seal's reach. One common pelvis carries both feet AND the short central tail.
export function swimPose(phase, effort, turn) {
  const sweep = sin(phase) * effort
  const sideSpeed = cos(phase) * effort
  return {
    hip: 0.26 * sweep + turn * 0.26,
    yaw: -0.29 * sin(phase - 0.48) * effort - turn * 0.24,
    // Both feet sweep in the same direction. The trailing one fans out.
    left: 0.44 + 0.2 * effort + 0.36 * sideSpeed,
    right: 0.44 + 0.2 * effort - 0.36 * sideSpeed,
  }
}

// A slight oblique view reveals the upright web as the ankle rolls. The first
// and fifth digits support its two long edges. The three inner tips sit back.
const digitArc = [0, 0.74, 1, 0.77, 0]
export function hindProfile(spread, side) {
  const span = (0.15 + 0.47 * spread) * (1 + side * 0.07)
  const reach = 0.93 - 0.09 * spread + side * 0.065
  const gap = 0.08 + 0.015 * spread
  const arch = 0.073 + 0.064 * spread
  const tilt = 0.025 - side * 0.04 * spread
  return digitArc.map((recess, i) => ({
    x: -reach + arch * recess + (i / 4) * tilt,
    y: gap + span * (i / 4),
  }))
}

// One continuous web. Round the two load-bearing outer toes, then scoop
// the four membrane edges back towards the ankle between adjacent knuckles.
function drawHindFoot(ctx, spread, side) {
  const toes = hindProfile(spread, side)
  const first = toes[0]
  const last = toes[4]
  const step = (last.y - first.y) / 4
  const radius = step * 0.4
  const web = ctx.createLinearGradient(-0.15, 0, -0.81, 0)
  web.addColorStop(0, S.body)
  web.addColorStop(0.42, S.back)
  web.addColorStop(1, S.web)
  ctx.save()
  ctx.scale(1, side)
  ctx.beginPath()
  ctx.moveTo(0, 0.018)
  ctx.bezierCurveTo(-0.21, 0.02, -0.48, first.y - radius, first.x + radius, first.y - radius)
  for (let i = 0; i < toes.length; i++) {
    const { x, y } = toes[i]
    if (i === 0 || i === 4) {
      ctx.quadraticCurveTo(x - radius, y, x + radius, y + radius)
    } else {
      ctx.quadraticCurveTo(x - 0.018, y, x + 0.018, y + step * 0.16)
    }
    const next = toes[i + 1]
    if (next) {
      const scoop = 0.032 + 0.029 * spread
      const outer = i === 3
      ctx.quadraticCurveTo(
        Math.max(x, next.x) + scoop,
        y + step / 2,
        next.x + (outer ? radius : 0.018),
        next.y - (outer ? radius : step * 0.16),
      )
    }
  }
  ctx.bezierCurveTo(last.x + 0.29, last.y + radius, -0.41, 0.215, -0.16, 0.2)
  ctx.quadraticCurveTo(-0.04, 0.21, 0, 0.225)
  ctx.fillStyle = web
  ctx.fill()
  ctx.lineWidth = 0.036
  ctx.strokeStyle = S.dark
  ctx.stroke()
  ctx.clip()

  // Taper the silver ridges into the spotted ankle. The membrane is darkest
  // at the scalloped edge and remains visible between the splayed digits.
  const fur = ctx.createLinearGradient(-0.18, 0, -0.86, 0)
  fur.addColorStop(0, S.body)
  fur.addColorStop(0.5, S.flipper)
  fur.addColorStop(1, side < 0 ? S.flipper : S.body)
  for (let i = 0; i < toes.length; i++) {
    const { x, y } = toes[i]
    const root = 0.095 + i * 0.018
    const width = (i === 0 || i === 4 ? 0.36 : 0.19) * step
    const mid = root + (y - root) * 0.57
    ctx.beginPath()
    ctx.moveTo(-0.16, root - 0.029)
    ctx.quadraticCurveTo(-0.48, mid - width, x + 0.042, y - width)
    ctx.quadraticCurveTo(x - 0.016, y, x + 0.045, y + width)
    ctx.quadraticCurveTo(-0.48, mid + width * 0.84, -0.16, root + 0.032)
    ctx.fillStyle = fur
    ctx.fill()
    ctx.beginPath()
    ctx.ellipse(x + 0.038, y, 0.027, step * 0.095, 0, 0, 2 * PI)
    ctx.fillStyle = S.belly
    ctx.fill()
  }
  ctx.fillStyle = S.spot
  for (let i = 0; i < 3; i++) {
    ctx.beginPath()
    ctx.ellipse(-0.25 - 0.084 * i, 0.115 + (i % 2) * 0.052, 0.036, 0.023, -0.4, 0, 2 * PI)
    ctx.fill()
  }
  ctx.restore()
}

export function makeSeal(makeSpots) {
  return {
    x: 0,
    y: 0,
    r: 30,
    px: 0,
    py: 0,
    vx: 0,
    vy: 0,
    maxSpeed: 320,
    accel: 2400,
    turnRate: 6.5,
    angle: 0,
    phase: 0,
    effort: 0,
    turn: 0,
    bite: 0,
    spots: makeSpots(7, 28),

    resetPose() {
      this.angle = this.phase = this.effort = this.turn = this.bite = 0
    },

    swim(dt, driven) {
      const speed = hypot(this.vx, this.vy)
      const error = speed > 1 ? angleDiff(Math.atan2(this.vy, this.vx) - this.angle) : 0
      this.angle = angleDiff(this.angle + clamp(error, this.turnRate * dt))
      this.turn += (clamp(error * 1.6, 1) - this.turn) * (1 - Math.exp(-dt * 16))
      const pace = min(1.7, speed / this.maxSpeed)
      const thrust =
        driven && hypot(this.x - this.px, this.y - this.py) > 0.01 ? min(1, pace * 2.4) : 0
      this.effort += (thrust - this.effort) * (1 - Math.exp(-dt * 12))
      this.phase += dt * PI * 2 * (0.65 + pace * 0.95)
      this.bite = max(0, this.bite - dt)
    },

    draw(ctx, reduced = false) {
      const { r, turn } = this
      const pose = swimPose(this.phase, reduced ? 0 : this.effort, turn)
      ctx.save()
      ctx.translate(this.x, this.y)
      ctx.rotate(this.angle)
      ctx.scale(r, r)
      const fur = ctx.createLinearGradient(0, -1.05, 0, 1.05)
      fur.addColorStop(0.21, S.rim)
      fur.addColorStop(0.47, S.body)
      fur.addColorStop(0.8, S.back)
      fur.addColorStop(0.88, S.rim)
      ctx.lineCap = ctx.lineJoin = 'round'
      const oval = (x, y, w, h, color, angle = 0) => {
        ctx.beginPath()
        ctx.ellipse(x, y, w, h, angle, 0, 2 * PI)
        ctx.fillStyle = color
        ctx.fill()
      }
      const fill = (color, line = 0.047) => {
        ctx.closePath()
        ctx.fillStyle = color
        ctx.fill()
        ctx.lineWidth = line
        ctx.strokeStyle = S.dark
        ctx.stroke()
      }

      // The chest occludes both shoulders in dorsal view. Only the short,
      // swept-back tips show outside the flanks until the seal steers.
      for (const side of [-1, 1]) {
        ctx.save()
        ctx.scale(1, side)
        ctx.translate(0.32, 0.41)
        ctx.rotate(-0.15 + 0.1 * this.effort - 0.38 * max(0, side * turn))
        ctx.beginPath()
        ctx.moveTo(0.075, 0.08)
        ctx.bezierCurveTo(-0.02, 0.29, -0.61, 0.47, -0.72, 0.36)
        ctx.quadraticCurveTo(-0.79, 0.23, -0.49, 0.13)
        ctx.quadraticCurveTo(-0.16, -0.1, 0.075, 0.08)
        fill(S.flipper, 0.04)
        // Follow the curved edge with a single row of five claws.
        for (let i = 0; i < 5; i++) {
          const x = -0.74 + 0.011 * (i - 1.65) ** 2
          const y = 0.244 + 0.036 * i
          ctx.beginPath()
          ctx.moveTo(x + 0.14, y - 0.04)
          ctx.lineTo(x, y)
          ctx.strokeStyle = S.claw
          ctx.lineWidth = 0.022
          ctx.stroke()
          oval(x + 0.008, y - 0.003, 0.021, 0.009, S.belly, -0.28)
        }
        ctx.restore()
      }

      // Both ankles follow the same lateral sweep. Only the roll and spread
      // swap, so the pair never beats up and down like a cetacean fluke.
      ctx.save()
      ctx.translate(-1.28, pose.hip)
      ctx.rotate(pose.yaw)
      // Underpaint the shared edge, keeping the water out of antialiased pixels.
      oval(0, 0, 0.075, 0.214, S.body)
      drawHindFoot(ctx, pose.left, -1)
      drawHindFoot(ctx, pose.right, 1)
      ctx.restore()

      // Meet the rotated ankles tangentially and keep the dorsal fur continuous.
      const offsetX = 0.225 * sin(pose.yaw)
      const offsetY = 0.225 * cos(pose.yaw)
      const body = new Path2D()
      body.moveTo(-1.28 + offsetX, pose.hip - offsetY)
      body.bezierCurveTo(-1.05, pose.hip - 0.31, -0.82, -0.54, -0.34, -0.6)
      body.bezierCurveTo(0.23, -0.69, 0.9, -0.54, 0.94, 0)
      body.bezierCurveTo(0.9, 0.54, 0.23, 0.69, -0.34, 0.6)
      body.bezierCurveTo(-0.82, 0.54, -1.05, pose.hip + 0.31, -1.28 - offsetX, pose.hip + offsetY)
      ctx.fillStyle = fur
      ctx.fill(body)
      ctx.save()
      ctx.clip(body)
      for (const { rx, ry, r: radius, a } of this.spots) {
        ctx.globalAlpha = Math.min(1, a * 1.42)
        oval(rx - 0.22, ry + max(0, -rx) * pose.hip, radius, radius * 0.7, S.spot)
      }

      // Fade the spotted back into the paler ankles across the turning joint.
      ctx.globalAlpha = 1
      ctx.translate(-1.28, pose.hip)
      ctx.rotate(pose.yaw)
      const blend = ctx.createLinearGradient(0, 0, 0.32, 0)
      blend.addColorStop(0, S.body)
      blend.addColorStop(1, S.body + '00')
      ctx.fillStyle = blend
      ctx.fillRect(-0.02, -0.5, 0.35, 1)
      ctx.restore()
      ctx.strokeStyle = S.dark
      ctx.lineWidth = 0.047
      ctx.stroke(body)

      // The short tail sits on the midline, above the web roots. Its base
      // blends into the rump without a dark seam across the back.
      ctx.save()
      ctx.translate(-1.28, pose.hip)
      ctx.rotate(pose.yaw)
      const tail = ctx.createLinearGradient(-0.055, 0, -0.37, 0)
      tail.addColorStop(0, S.body)
      tail.addColorStop(1, S.belly)
      ctx.beginPath()
      ctx.moveTo(0.035, -0.114)
      ctx.quadraticCurveTo(-0.09, -0.128, -0.32, -0.048)
      ctx.quadraticCurveTo(-0.42, 0, -0.32, 0.048)
      ctx.quadraticCurveTo(-0.09, 0.128, 0.035, 0.114)
      ctx.fillStyle = tail
      ctx.fill()
      const tailEdge = ctx.createLinearGradient(0.035, 0, -0.16, 0)
      tailEdge.addColorStop(0, S.dark + '00')
      tailEdge.addColorStop(1, S.dark)
      ctx.strokeStyle = tailEdge
      ctx.lineWidth = 0.023
      ctx.stroke()
      ctx.restore()

      // Smooth earless head leads a turn, with a short muzzle, whisker pads and closed nares.
      ctx.translate(0.46, 0)
      ctx.rotate(turn * 0.35)
      const face = ctx.createRadialGradient(0.19, -0.17, 0, 0.27, 0, 0.64)
      face.addColorStop(0, S.rim)
      face.addColorStop(0.72, S.body)
      face.addColorStop(1, S.body)
      ctx.beginPath()
      ctx.moveTo(-0.17, -0.42)
      ctx.bezierCurveTo(0.24, -0.71, 0.84, -0.49, 0.88, 0)
      ctx.bezierCurveTo(0.84, 0.49, 0.24, 0.71, -0.17, 0.42)
      ctx.fillStyle = face
      ctx.fill()
      ctx.strokeStyle = S.dark
      ctx.lineWidth = 0.043
      ctx.stroke()
      // Blend the nape into the shoulders rather than leaving a hard collar seam.
      oval(0.14, 0, 0.47, 0.432, face)
      for (const side of [-1, 1]) {
        oval(0.13, 0.24 * side, 0.058, 0.045, S.spot)
        oval(-0.02, 0.13 * side, 0.077, 0.058, S.spot)
      }
      const bite = reduced ? 0 : sin((this.bite / 0.17) * PI)
      oval(0.86 + bite * 0.085, 0, 0.136 + bite * 0.085, 0.18, S.dark)
      for (const side of [-1, 1]) {
        ctx.save()
        ctx.scale(1, side)
        oval(0.46, 0.319, 0.154, 0.133, S.dark, 0.32)
        oval(0.5, 0.276, 0.046, 0.046, S.rim)
        oval(0.395, 0.365, 0.018, 0.018, S.body)
        oval(0.78, 0.135, 0.2, 0.182, S.belly)
        ctx.strokeStyle = S.whisker
        ctx.lineWidth = 0.021
        for (let i = 0; i < 4; i++) {
          oval(0.688 + i * 0.055, 0.155, 0.015, 0.015, S.back)
          ctx.beginPath()
          ctx.moveTo(0.69 + i * 0.055, 0.18)
          ctx.quadraticCurveTo(0.8 + i * 0.084, 0.44, 0.58 + i * 0.18, 0.72 - i * 0.061)
          ctx.stroke()
        }
        oval(0.922, 0.065, 0.085, 0.04, S.dark, 0.77)
        ctx.restore()
      }
      ctx.restore()
    },
  }
}

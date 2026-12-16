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
    left: 0.34 + 0.28 * effort + 0.32 * sideSpeed,
    right: 0.34 + 0.28 * effort - 0.32 * sideSpeed,
  }
}

// Half-widths in seal radii. The open web increases vertical depth, so the
// projected pair is still much slimmer than the chest even at mid-stroke.
export function hindProfile(spread) {
  return {
    reach: 0.94 - 0.105 * spread,
    edge: 0.105 + 0.088 * spread,
    gap: 0.012 + 0.03 * spread,
  }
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

      // The web opens in a near-vertical plane. From above we see the two slim
      // dorsal edges, not two fans. A little roll exposes more of the trailing foot.
      ctx.save()
      ctx.translate(-1.28, pose.hip)
      ctx.rotate(pose.yaw)
      for (const side of [-1, 1]) {
        const spread = side < 0 ? pose.left : pose.right
        const { reach, edge, gap } = hindProfile(spread)
        ctx.save()
        ctx.scale(1, side)
        ctx.beginPath()
        ctx.moveTo(0.13, 0)
        ctx.bezierCurveTo(-0.2, 0, -0.57, gap, -reach + 0.065, gap)
        ctx.quadraticCurveTo(-reach - 0.035, gap, -reach, edge * 0.5)
        ctx.bezierCurveTo(-reach + 0.09, edge * 1.18, -0.48, edge, -0.32, 0.169)
        ctx.quadraticCurveTo(-0.14, 0.178, 0.12, 0.26)
        fill(S.back, 0.035)
        ctx.strokeStyle = S.body
        ctx.lineWidth = 0.029
        ctx.beginPath()
        ctx.moveTo(-0.13, 0.154)
        ctx.quadraticCurveTo(-0.37, 0.11, -reach + 0.088, edge * 0.55)
        ctx.stroke()
        ctx.restore()
      }
      // Short, flattened tail. The tip stays between the two much longer hind feet.
      ctx.beginPath()
      ctx.moveTo(0.1, -0.135)
      ctx.quadraticCurveTo(-0.1, -0.12, -0.33, -0.058)
      ctx.quadraticCurveTo(-0.41, 0, -0.33, 0.058)
      ctx.quadraticCurveTo(-0.1, 0.12, 0.1, 0.135)
      fill(S.belly, 0.035)
      ctx.restore()

      // Rounded chest held steady. Lumbar flexion leads the hind feet.
      ctx.beginPath()
      ctx.moveTo(0.94, 0)
      ctx.bezierCurveTo(0.9, -0.54, 0.23, -0.69, -0.34, -0.6)
      ctx.bezierCurveTo(-0.82, -0.54, -1.05, pose.hip - 0.31, -1.32, pose.hip - 0.21)
      ctx.quadraticCurveTo(-1.47, pose.hip, -1.32, pose.hip + 0.21)
      ctx.bezierCurveTo(-1.05, pose.hip + 0.31, -0.82, 0.54, -0.34, 0.6)
      ctx.bezierCurveTo(0.23, 0.69, 0.9, 0.54, 0.94, 0)
      fill(fur)
      ctx.save()
      ctx.clip()
      for (const { rx, ry, r: radius, a } of this.spots) {
        ctx.globalAlpha = Math.min(1, a * 1.42)
        oval(rx - 0.22, ry + max(0, -rx) * pose.hip, radius, radius * 0.7, S.spot)
      }
      ctx.restore()

      // Short steering flippers fold back along the sides during straight swimming.
      for (const side of [-1, 1]) {
        ctx.save()
        ctx.scale(1, side)
        ctx.translate(0.39, 0.42)
        ctx.rotate(0.18 + 0.12 * this.effort - 0.62 * max(0, side * turn))
        ctx.beginPath()
        ctx.moveTo(0.075, 0.08)
        ctx.bezierCurveTo(-0.02, 0.29, -0.61, 0.47, -0.72, 0.36)
        ctx.quadraticCurveTo(-0.79, 0.23, -0.49, 0.13)
        ctx.quadraticCurveTo(-0.16, -0.1, 0.075, 0.08)
        fill(S.back)
        ctx.lineWidth = 0.021
        ctx.strokeStyle = S.claw
        for (let i = 0; i < 5; i++) {
          ctx.beginPath()
          ctx.moveTo(-0.6 + i * 0.017, 0.212 + i * 0.041)
          ctx.lineTo(-0.735 + i * 0.017, 0.25 + i * 0.041)
          ctx.stroke()
        }
        ctx.restore()
      }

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

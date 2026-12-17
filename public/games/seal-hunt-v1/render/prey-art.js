// SH-18. Author in hundredths of the catch radius. Cache only the rigid parts,
// leaving the tail, squid arms and electricity free to move independently.
// No DOM work at import time: entities/prey.js also runs in the Node simulation.
import { PALETTE } from '../core/theme.js'

const { ink, pearl } = PALETTE.fish
// Rasterise once near display resolution. A phone-sized catch should not
// have to resample a 250 px bitmap with a high-quality filter every frame.
const resolutions = [0.125, 0.25, 0.5, 1].map((scale) => ({ scale, cache: new WeakMap() }))
const turn = Math.PI * 2

function paint(ctx, d, fill, edge = ink, width = 6) {
  const shape = new Path2D(d)
  if (fill) {
    ctx.fillStyle = fill
    ctx.fill(shape)
  }
  if (edge) {
    ctx.strokeStyle = edge
    ctx.lineWidth = width
    ctx.stroke(shape)
  }
}

function spot(ctx, x, y, r, color, height = r) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.ellipse(x, y, r, height, 0, 0, turn)
  ctx.fill()
}

function shade(ctx, top, bottom, ...tones) {
  const grad = ctx.createLinearGradient(0, top, 0, bottom)
  tones.forEach((tone, i) => grad.addColorStop(i / (tones.length - 1), tone))
  return grad
}

function eye(ctx, x, y, r, c) {
  spot(ctx, x, y, r + 3, c.belly)
  spot(ctx, x, y, r, c.eye)
  spot(ctx, x - r * 0.26, y - r * 0.36, r * 0.33, pearl)
  spot(ctx, x + r * 0.44, y + r * 0.36, r * 0.14, c.body)
}

// The three plump profiles are the daily shoal targets. Nose, back, tail
// peduncle and fin geometry vary even between fish with the same paint.
const fins = {
  goldie: {
    side: 'M-87 -9 C-52 -14 -40 -64 18 -61 Q75 -60 96 -11 Q104 7 89 19 C56 62 -2 79 -53 36 Q-72 10 -87 9 Q-95 0 -87 -9Z',
    crest:
      'M-59 -23 Q-47 -40 -61 -63 Q-32 -58 -15 -79 Q10 -94 43 -50Z M-58 20 Q-51 49 -65 61 Q-27 56 -12 40Z M-6 44 Q-9 68 -27 76 Q9 82 28 51Z',
    tail: 'M8 -8 C-8 -39 -37 -55 -71 -52 C-50 -40 -68 -22 -35 0 C-63 7 -51 39 -71 49 C-32 58 -3 32 8 8Z',
    pattern:
      'M-40 -11 Q-27 -12 -27 -24 M-20 -22 Q-7 -24 -8 -34 M1 -24 Q14 -24 13 -36 M-28 4 Q-14 3 -15 -10 M-7 -4 Q6 -5 5 -16',
    head: [57, -13, 16],
    joint: -77,
    height: 61,
  },
  sardine: {
    side: 'M-81 -9 C-49 -16 -30 -55 18 -55 Q71 -54 101 0 C71 47 32 63 -6 52 C-38 44 -59 13 -81 9 Q-89 0 -81 -9Z',
    crest: 'M-39 -35 Q-26 -45 -31 -74 Q-4 -73 19 -47Z M-60 17 L-55 44 Q-31 45 -23 33Z',
    tail: 'M9 -7 Q-22 -41 -65 -44 Q-50 -11 -34 0 Q-50 13 -65 44 Q-27 42 9 7Z',
    head: [61, -9, 15],
    joint: -74,
    height: 55,
  },
  codling: {
    side: 'M-86 -12 C-48 -17 -36 -52 16 -56 C56 -60 87 -37 98 -1 C100 21 70 47 38 53 Q-6 64 -46 29 Q-66 16 -86 13 Q-96 0 -86 -12Z',
    crest:
      'M-74 -13 Q-79 -30 -62 -40 L-49 -28 Q-56 -47 -32 -61 L-15 -43 Q-7 -74 11 -79 L36 -44Z M-65 17 L-58 40 L-21 39Z',
    tail: 'M5 -12 Q-29 -42 -55 -32 Q-69 -1 -55 36 Q-29 44 5 10Z',
    pattern: 'M-78 -3 Q-11 1 4 -14 Q20 -24 42 -20',
    head: [62, -16, 15],
    joint: -78,
    height: 56,
  },
  herring: {
    side: 'M-95 -9 C-63 -15 -23 -45 27 -43 Q78 -39 114 0 Q69 43 23 43 C-31 40 -54 19 -95 9Z',
    crest: 'M-39 -26 L-37 -65 Q-14 -64 12 -35Z M-67 16 L-61 36 L-29 29Z',
    tail: 'M10 -6 Q-25 -45 -68 -51 L-40 0 L-68 51 Q-25 45 10 6Z',
    pattern: 'M-83 -3 Q-21 -12 34 -9',
    head: [71, -8, 14],
    joint: -90,
    height: 43,
  },
  sprat: {
    side: 'M-92 -8 Q-46 -36 2 -39 Q65 -44 107 -3 Q88 25 43 36 Q-2 48 -92 8Z',
    crest: 'M-30 -30 L-5 -59 Q21 -53 27 -33Z M-43 26 L-38 40 L-13 30Z',
    tail: 'M10 -5 Q-15 -41 -60 -47 Q-57 -21 -39 0 Q-53 16 -58 38 Q-18 33 10 5Z',
    head: [67, -8, 14],
    joint: -86,
    height: 39,
  },
  anchovy: {
    side: 'M-95 -8 Q28 -57 121 -4 L102 10 Q79 35 33 35 Q-6 37 -95 9Z',
    crest: 'M-50 -19 L-47 -45 Q-21 -46 -3 -28Z M-52 17 L-53 36 L-11 23Z',
    tail: 'M9 -6 L-68 -41 L-40 0 L-68 41 L9 6Z',
    pattern: 'M-87 -2 Q-15 -14 54 -11 L54 3 Q-24 0 -87 3Z',
    head: [74, -7, 13],
    joint: -90,
    height: 34,
  },
  smelt: {
    side: 'M-99 -9 C-58 -10 14 -62 93 -18 L118 -1 Q95 23 56 33 Q-3 48 -99 8Z',
    crest: 'M-71 -13 L-71 -27 L-51 -19 M-28 -27 L-24 -55 Q4 -52 28 -32Z M-59 16 L-57 37 L-27 26Z',
    tail: 'M9 -6 Q-36 -49 -64 -44 L-41 0 L-65 43 Q-40 51 9 6Z',
    pattern: 'M-93 0 Q0 -11 55 -7',
    head: [77, -6, 13],
    joint: -93,
    height: 38,
  },
  sandlance: {
    side: 'M-105 -6 Q-2 -34 71 -16 L132 -1 L89 12 Q31 32 -105 6Z',
    crest: 'M-84 -9 Q-39 -40 60 -27 L76 -13Z',
    tail: 'M6 -5 L-46 -28 L-30 0 L-46 28 L6 5Z',
    pattern: 'M-95 1 Q8 -7 66 -2',
    head: [82, -3, 10],
    joint: -99,
    height: 23,
  },
  capelin: {
    side: 'M-103 -6 Q-17 -33 42 -28 Q93 -25 121 0 Q57 52 -103 6Z',
    crest: 'M-66 -13 L-68 -24 L-49 -17 M-24 -19 L-29 -44 L17 -24Z M-65 12 L-60 24 L-29 17Z',
    tail: 'M7 -6 Q-18 -36 -52 -35 L-30 0 L-50 34 Q-12 30 7 6Z',
    pattern: 'M-97 1 Q15 -10 62 -5',
    head: [85, -5, 11],
    joint: -97,
    height: 28,
  },
}

function profile(sp) {
  return (
    fins[sp.name] ||
    (sp.variant === 'round' ? fins.goldie : sp.variant === 'eel' ? fins.capelin : fins.herring)
  )
}

function fishBody(ctx, sp) {
  const { name, scheme: c, prize } = sp
  const { side, crest, pattern, head, height: h } = profile(sp)
  const [x, y, r] = head

  paint(ctx, crest, shade(ctx, -h * 1.4, h, c.fin, c.back, c.fin))
  if (name === 'codling') paint(ctx, 'M82 21 Q94 44 74 52', null, c.belly, 5)

  // A cool dark back, opalescent flank and bright, light-catching belly.
  const scales = ctx.createLinearGradient(0, -h, 0, h)
  scales.addColorStop(0, c.back)
  scales.addColorStop(0.4, c.body)
  scales.addColorStop(0.73, c.belly)
  scales.addColorStop(0.88, c.belly)
  scales.addColorStop(1, c.fin)
  paint(ctx, side, scales, null)
  ctx.save()
  ctx.clip(new Path2D(side))
  paint(ctx, side, null, pearl + '98', 17)
  if (name === 'codling') {
    for (const [px, py, size] of [
      [-48, -19, 7],
      [-28, -27, 10],
      [-2, -35, 7],
      [20, -40, 9],
      [5, -23, 6],
      [-37, 9, 5],
      [-11, 5, 8],
      [42, -31, 5],
    ]) {
      spot(ctx, px, py, size, c.back, size * 0.82)
    }
  }
  if (pattern) {
    const stripe = name === 'smelt' || name === 'capelin' ? PALETTE.fish.coral.belly : pearl
    paint(ctx, pattern, name === 'anchovy' ? stripe : null, stripe + 'B0', 4)
  }
  if (name === 'sardine') {
    for (let i = 0; i < 5; i++) spot(ctx, 22 - i * 18, -20 + i * i * 0.8, 6 - i * 0.48, c.back)
  }
  if (name === 'sprat') spot(ctx, 30, -12, 9, c.back)
  // Gill plate, then a short jaw tucked into the nose.
  ctx.translate(x, y)
  ctx.scale(r / 15, r / 15)
  paint(ctx, 'M-25 -16 Q-42 10 -16 29', null, c.back + 'B8', 4)
  paint(ctx, 'M19 11 Q28 21 51 9', null, c.eye, 4)
  ctx.restore()
  paint(ctx, side, null, ink, 6)

  // Near pectoral fin. A swept silhouette stays readable down to a phone scale.
  ctx.save()
  ctx.translate(x - 28, 8)
  ctx.scale(h / 54, h / 54)
  paint(ctx, 'M0 0 Q-23 -7 -46 13 Q-15 28 -1 12Z', c.fin, c.back, 4)
  paint(ctx, 'M-33 12 L-10 5', null, c.belly, 3)
  ctx.restore()
  eye(ctx, x, y, r, c)
  if (prize)
    paint(
      ctx,
      'M-9 -74 Q-6 -53 10 -52 Q-7 -50 -9 -30 Q-12 -50 -28 -52 Q-12 -55 -9 -74',
      pearl,
      null,
    )
}

function tailFin(ctx, sp) {
  const { scheme: c } = sp
  const { tail } = profile(sp)
  paint(ctx, tail, shade(ctx, -47, 49, c.belly, c.fin, c.back, c.fin, c.body))
  ctx.clip(new Path2D(tail))
  paint(ctx, 'M1 0 Q-24 -6 -54 -31 M1 0 Q-24 6 -54 31', null, c.belly + 'BB', 4)
}

function squid(ctx, sp) {
  const c = sp.scheme
  // Paired translucent wings taper into the mantle. A pale edge separates
  // them from the darker mantle even when the whole squid is only 20 px high.
  const wing = shade(ctx, -94, -15, c.belly, c.fin, c.back)
  for (const sign of [-1, 1]) {
    ctx.save()
    ctx.scale(sign, 1)
    paint(ctx, 'M7 -92 C28 -90 81 -57 77 -20 Q74 -5 34 -20Z', wing)
    paint(ctx, 'M23 -71 Q55 -57 65 -35', null, c.belly, 4)
    ctx.restore()
  }
  paint(
    ctx,
    'M-42 23 Q-49 -56 -8 -99 Q0 -107 8 -99 Q49 -56 42 23Z',
    shade(ctx, -100, 25, c.back, c.body, c.fin, c.belly),
  )
  paint(ctx, 'M-31 -27 Q-26 -66 -6 -85', null, c.belly, 6)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) spot(ctx, side * (10 + 7 * i), -57 + i * 18, 4, c.belly)
  }
  paint(
    ctx,
    'M-44 4 Q0 16 44 4 C73 32 41 61 0 59 C-41 61 -73 32 -44 4Z',
    shade(ctx, 5, 59, c.fin, c.belly, c.fin),
  )
  for (const side of [-1, 1]) eye(ctx, side * 32, 29, 15, c)
}

// Eight short, overlapping arms and two longer feeding tentacles. The
// travelling wave reaches the tips after the base. Draw the far arms first.
function arms(ctx, c, phase, effort) {
  ctx.lineCap = 'round'
  for (let pair = 4; pair >= 0; pair--) {
    const long = pair === 3
    const back = pair === 4 || pair === 2
    for (const side of [-1, 1]) {
      const t = phase * 5 + side * pair * 0.66
      const x = side * (pair * 9 + 3)
      const endX = (long ? side * 54 : x * 1.65) + Math.sin(t - 1.6) * 12 * effort
      const endY = long ? 124 : 102 - pair * 6
      const bend = Math.sin(t) * 16 * effort
      ctx.beginPath()
      ctx.moveTo(x, 41)
      ctx.bezierCurveTo(x + bend, 77, endX - side * (long ? 24 : 9) + bend, endY + 1, endX, endY)
      ctx.strokeStyle = ink
      ctx.lineWidth = long ? 14 : 18
      ctx.stroke()
      ctx.strokeStyle = back ? c.body : c.fin
      ctx.lineWidth = long ? 7 : 11
      ctx.stroke()
      if (long) {
        spot(ctx, endX, endY, 9, ink, 10)
        spot(ctx, endX, endY, 6, c.body, 7)
      }
    }
  }
}

function seaStar(ctx, sp) {
  const c = sp.scheme
  const electric = sp.variant === 'lightning'
  const shape = new Path2D()
  // Trace five connected rays. The common star has curled, round tips.
  // The pickup has angular, double-stepped rays and a bolt at its centre.
  const step = turn / 5
  const base = electric ? 43 : 47
  const x = Math.sin(step / 2) * base
  const y = -Math.cos(step / 2) * base
  shape.moveTo(-x, y)
  for (let i = 0; i < 5; i++) {
    const a = i * step
    const point = (u, v) => [u * Math.cos(a) - v * Math.sin(a), u * Math.sin(a) + v * Math.cos(a)]
    if (electric) {
      shape.lineTo(...point(-24, -71))
      shape.lineTo(...point(-12, -60))
      shape.lineTo(...point(3, -102))
      shape.lineTo(...point(15, -59))
      shape.lineTo(...point(26, -68))
      shape.lineTo(...point(x, y))
    } else {
      shape.bezierCurveTo(...point(-15, -50), ...point(-20, -86), ...point(0, -94))
      shape.bezierCurveTo(...point(17, -100), ...point(10, -53), ...point(x, y))
    }
  }
  shape.closePath()
  const tone = ctx.createRadialGradient(-7, -9, 0, 0, 0, 100)
  tone.addColorStop(0, c.belly)
  tone.addColorStop(0.58, c.body)
  tone.addColorStop(1, c.back)
  ctx.fillStyle = tone
  ctx.fill(shape)
  ctx.strokeStyle = ink
  ctx.lineWidth = 9
  ctx.stroke(shape)
  ctx.strokeStyle = electric ? pearl : c.belly
  ctx.lineWidth = 4
  ctx.stroke(shape)
  for (let i = 0; i < 5; i++) {
    ctx.rotate(step)
    if (electric) {
      paint(ctx, 'M2 -91 L11 -52 L22 -60 L21 -36 L0 -18Z', pearl, null)
    } else {
      paint(ctx, 'M1 -84 Q-1 -39 20 -29 L10 -17 Q-6 -38 1 -84', c.back + '65', null)
      for (let k = 0; k < 3; k++) spot(ctx, -3, -32 - k * 19, 7 - k, c.fin || pearl)
    }
  }
  if (electric) {
    paint(ctx, 'M-1 -43 L26 -43 L7 -8 L27 -8 L-15 47 L-6 10 L-27 10Z', ink, pearl, 4)
  } else {
    spot(ctx, -3, -4, 12, c.belly)
    spot(ctx, -6, -7, 5, pearl)
  }
}

function electricity(ctx, c, phase) {
  ctx.save()
  const size = 205 + Math.sin(phase * 5) * 16
  const halo = ctx.createRadialGradient(0, 0, 35, 0, 0, size)
  halo.addColorStop(0, c.glow)
  halo.addColorStop(0.46, c.glow + '91')
  halo.addColorStop(1, c.spark + '00')
  spot(ctx, 0, 0, size, halo)
  ctx.rotate(Math.sin(phase * 3) * 0.22)
  ctx.lineCap = 'round'
  ctx.strokeStyle = c.spark
  ctx.lineWidth = 8
  for (let i = 0; i < 3; i++) {
    ctx.rotate(turn / 3)
    ctx.beginPath()
    ctx.moveTo(118, -14)
    ctx.lineTo(149, -2)
    ctx.lineTo(136, 8)
    ctx.lineTo(165, 21)
    ctx.stroke()
  }
  ctx.restore()
}

// One transparent canvas per rigid layer, keyed by the shared catalogue
// entry. Compositing a single layer also keeps edge/expiry fades even.
function layer(sp, scale, draw, width, height, x, y) {
  const bitmap = document.createElement('canvas')
  bitmap.width = Math.ceil(width * scale)
  bitmap.height = Math.ceil(height * scale)
  const ctx = bitmap.getContext('2d')
  ctx.scale(bitmap.width / width, bitmap.height / height)
  ctx.translate(x, y)
  ctx.lineJoin = ctx.lineCap = 'round'
  draw(ctx, sp)
  return (target) => target.drawImage(bitmap, -x, -y, width, height)
}

function artwork(sp, scale) {
  if (sp.variant === 'squid') return { body: layer(sp, scale, squid, 168, 177, 84, 111) }
  if (sp.variant === 'star' || sp.variant === 'lightning') {
    return { body: layer(sp, scale, seaStar, 220, 220, 110, 110) }
  }
  return {
    body: layer(sp, scale, fishBody, 250, 184, 110, 92),
    tail: layer(sp, scale, tailFin, 96, 124, 80, 62),
    joint: profile(sp).joint,
  }
}

export function drawAnimal(ctx, sp, pixelRadius, phase, swim, kick) {
  const { scale, cache } =
    resolutions.find((level) => pixelRadius <= 100 * level.scale) || resolutions.at(-1)
  if (!cache.has(sp)) cache.set(sp, artwork(sp, scale))
  const { body, tail, joint } = cache.get(sp)
  if (tail) {
    const wag = Math.sin(phase * 15) * (0.16 + 0.18 * swim + 0.15 * kick)
    ctx.save()
    ctx.translate(joint, 0)
    ctx.rotate(wag)
    ctx.scale(1 - 0.6 * wag * wag, 1 + 0.18 * kick)
    tail(ctx)
    ctx.restore()
  } else if (sp.variant === 'squid') {
    arms(ctx, sp.scheme, phase, swim)
  } else if (sp.variant === 'lightning') {
    electricity(ctx, sp.scheme, phase)
  }
  body(ctx)
}

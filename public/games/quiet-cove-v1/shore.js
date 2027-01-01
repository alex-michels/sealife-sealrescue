// Original illustration drawn into local Phaser CanvasTextures. The backdrop is painted once.
const W = 960
const H = 432
const tau = Math.PI * 2
const sin = Math.sin

function oval(c, x, y, rx, ry, color, angle = 0) {
  c.fillStyle = color
  c.beginPath()
  c.ellipse(x, y, rx, ry, angle, 0, tau)
  c.fill()
}

function shape(c, d, paint) {
  c.fillStyle = paint
  c.fill(new Path2D(d))
}

function line(c, d, stroke, width = 2) {
  c.strokeStyle = stroke
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.lineWidth = width
  c.stroke(new Path2D(d))
}

function gradient(c, y, to, top, bottom) {
  const g = c.createLinearGradient(0, y, 0, to)
  g.addColorStop(0, top)
  g.addColorStop(1, bottom)
  return g
}

function backdrop(c) {
  c.fillStyle = gradient(c, 0, 180, '#90c7d1', '#ffe9c3')
  c.fillRect(0, 0, W, H)
  for (const size of [86, 63, 44])
    oval(c, 673, 99, size, size, size === 44 ? '#ffe9a4' : '#fff7dd3c')
  shape(
    c,
    'M0 56 Q115 40 170 57 Q248 63 266 71 L0 68Z M484 48 Q526 38 573 45 L659 54 L459 53Z M742 78 Q812 61 960 73 L960 86Z',
    '#fffaf065',
  )
  shape(
    c,
    'M0 98 Q71 83 152 90 L251 115 L310 109 L397 123 L451 144 L605 170 L0 187Z M682 159 Q777 129 814 129 L898 113 L960 95 L960 177 Z',
    '#94b6b8',
  )
  shape(
    c,
    'M0 82 L45 71 L92 90 L111 111 L235 117 L296 154 L420 166 L453 182 L0 181Z M759 162 L812 142 L855 136 L874 123 L960 114 L960 190Z',
    '#658b91',
  )
  shape(
    c,
    'M0 109 L68 115 L108 134 L173 139 L198 152 L263 158 L279 180 L0 191Z M793 172 L845 159 L863 147 L928 142 L960 128 L960 188Z',
    '#375e69',
  )
  // Lighthouse on the far headland and its little switchback path.
  shape(c, 'M117 118 L126 63 L143 63 L153 125Z', '#fff3d4')
  shape(c, 'M123 82 H146 L149 97 H121 Z', '#c95f43')
  shape(c, 'M136 63 L143 63 L153 125 L141 121Z', '#223e513b')
  c.fillStyle = '#15394b'
  c.fillRect(120, 60, 29, 6)
  c.fillRect(125, 45, 19, 16)
  c.fillRect(129, 108, 7, 13)
  c.fillStyle = '#ffe99d'
  c.fillRect(128, 49, 12, 10)
  shape(c, 'M118 46 L135 33 L151 46Z', '#b64d36')
  line(c, 'M135 32 V26', '#14374b', 2)
  shape(c, 'M45 119 L86 110 L158 115 L185 128 L237 135 L255 163 L52 147Z', '#5a8280')
  line(c, 'M134 119 Q113 122 149 127 T179 139 Q172 143 191 146', '#c3c4a0', 3)
  for (let i = 0; i < 5; i++) {
    const x = 370 + i * 31,
      y = 57 + Math.cos(i * 1.6) * 11 + i * 5
    line(c, `M${x} ${y} q6 -2 9 4 q1 -6 9 -7`, '#264e60', 2.4)
  }
  c.fillStyle = gradient(c, 169, 297, '#378798', '#80cac1')
  c.fillRect(0, 169, W, 263)
  for (let i = 0; i < 112; i++) {
    let x = (i * 137.58) % W,
      y = 170 + ((i * 29.31) % 114)
    line(c, `M${x} ${y} h${5 + (i % 13) * 3}`, i % 3 ? '#d4f7ed49' : '#164e6038', 1 + (i % 3))
  }
  for (let i = 0; i < 17; i++)
    oval(c, 673 + sin(i * 4.76) * i * 2.7, 169 + i * 5, 12 + ((i * 7) % 29), 1.8, '#ffe9b284')
}

function cliff(c, x, y, scale, flip = 1) {
  c.save()
  c.translate(x, y)
  c.scale(scale * flip, scale)
  shape(c, 'M-63 2 L-48 -26 L-28 -38 L4 -42 L36 -28 L50 -7 L59 5 Q6 11 -63 2Z', '#304d5b')
  shape(c, 'M-59 -1 L-47 -26 L-26 -38 L4 -42 L23 -34 L-4 -28 L-32 -11Z', '#79959a')
  shape(c, 'M-4 -28 L23 -34 L35 -27 L46 -8 L17 -18Z', '#54727e')
  line(c, 'M-37 -29 L-20 -36 L0 -38', '#aec3b4', 2)
  c.restore()
}

function beach(c) {
  shape(
    c,
    'M0 251 Q121 218 279 232 C383 250 570 222 668 234 Q767 216 960 239 L960 450 H0Z',
    '#f0d8ac',
  )
  shape(
    c,
    'M0 283 Q166 210 434 263 C554 280 801 212 960 260 L960 280 Q776 240 629 273 Q368 291 273 265 Q90 239 0 295Z',
    '#f8e5c4',
  )
  shape(c, 'M0 382 Q186 347 340 361 Q543 394 717 355 Q829 332 960 355 V440 H0Z', '#d4b28b')
  for (let i = 0; i < 225; i++) {
    const x = (i * 371.73) % W,
      y = 254 + ((i * 23.434) % 178)
    oval(
      c,
      x,
      y,
      1 + (i % 4),
      0.8 + (i % 3) * 0.45,
      i % 4 ? '#97664b48' : '#fff5cd9f',
      sin(i) * 0.45,
    )
  }
  cliff(c, 19, 307, 1.51)
  cliff(c, 941, 295, 1.3, -1)
  cliff(c, 878, 314, 0.65)
  cliff(c, 102, 319, 0.48)
}

function grass(c, x, y, scale) {
  c.save()
  c.translate(x, y)
  c.scale(scale, scale)
  for (let i = 0; i < 20; i++) {
    const w = sin(i * 2.63) * 40,
      h = 15 + ((i * 39) % 48)
    line(
      c,
      `M${i - 11} 0 q${w / 3} ${-h * 0.9} ${w} ${-h}`,
      ['#51715f', '#90a16b', '#c4b872', '#355f59'][i % 4],
      3,
    )
    if (i % 6 === 0) oval(c, w + i - 11, -h, 5, 4, '#e78a72')
  }
  c.restore()
}

// Three distinct structures respond to the three projects. Visitors stay on the sand.
function foreground(c, levels) {
  const [path, lookout, sign] = levels
  if (path) {
    c.fillStyle = '#aa7555'
    c.fillRect(0, 409, W, 23)
    for (let i = 0; i < path * 14; i++) {
      c.fillStyle = i % 3 ? '#d8a56c' : '#f1bc86'
      c.fillRect(23 * i, 408, 21, 24)
    }
    for (let i = 0; i <= path * 4; i++) {
      const x = 26 + i * 78
      c.fillStyle = '#734b3e'
      c.fillRect(x - 5, 381, 12, 34)
      c.fillStyle = '#f1d2a4'
      c.fillRect(x - 5, 381, 12, 6)
      if (i) line(c, `M${x - 77} 388 q40 23 78 0`, '#845640', 3)
    }
  }
  if (lookout) {
    const x = 853,
      y = 399
    c.save()
    c.translate(x, y)
    line(c, 'M-28 0 L-21 -69 H20 L29 0 M-25 -53 L25 -12 M24 -53 L-25 -12', '#584339', 8)
    c.fillStyle = '#c8915c'
    c.fillRect(-34, -78, 69, 20)
    if (lookout > 1) {
      line(c, 'M-28 -78 V-106 H28 V-78', '#583b3a', 5)
      shape(c, 'M-46 -103 L-18 -119 H24 L47 -103Z', '#c6523c')
    }
    if (lookout > 2) {
      line(c, 'M0 -120 V-153', '#5b4135', 3)
      shape(c, 'M0 -151 L33 -145 L0 -135Z', '#d95037')
    }
    c.restore()
  }
  for (let i = 0; i < sign; i++) {
    const x = 77 + i * 44
    c.fillStyle = '#754f3e'
    c.fillRect(x - 3, 350, 7, 48)
    c.fillStyle = '#24465b'
    c.fillRect(x - 17, 336, 35, 26)
    line(c, `M${x + 8} 349 h-15 l5 -6 m-5 6 l5 6`, '#fce5a0', 3)
  }
  grass(c, 25, 398, 1.2)
  grass(c, 942, 422, 1.6)
  grass(c, 921, 404, 0.75)
  cliff(c, 12, 421, 0.76, -1)
  cliff(c, 943, 441, 1.12)
}

// A resting sea lion. Pose the neck and foreflipper around their own joints.
function lion(c, index, seconds) {
  const dark = ['#4a3834', '#4d443d', '#363238'][index % 3]
  const fur = ['#a66b42', '#846451', '#68534a'][index % 3]
  const gold = ['#e2ab6a', '#d7ae82', '#b08b68'][index % 3]
  const phase = seconds * 0.95 + index * 3.1
  const chin = sin(phase) * 1.1
  oval(c, 0, 2, 58, 8, '#76503d45')
  shape(c, 'M19 -9 Q47 -4 57 -13 Q66 -8 48 0 Q68 1 57 4 L25 2Z', dark)
  const g = gradient(c, -32, 0, fur, dark)
  c.beginPath()
  c.moveTo(-44, -27)
  c.bezierCurveTo(-31, -39, -9, -26 + chin, 10, -23 + chin)
  c.bezierCurveTo(32, -19, 27, -11, 48, -5)
  c.bezierCurveTo(38, 4, -21, 6, -34, -2)
  c.quadraticCurveTo(-51, -11, -44, -27)
  c.fillStyle = g
  c.fill()
  line(c, `M-33 -30 Q-26 -34 -3 ${-24 + chin}`, gold, 2.4)
  c.save()
  c.translate(-21, -14)
  c.rotate(sin(phase) * 0.045)
  shape(c, 'M1 0 Q-1 11 15 18 Q2 24 -10 14 L-13 2Z', dark)
  line(c, 'M-12 2 Q-13 14 0 18', fur, 2)
  c.restore()
  c.save()
  c.translate(-31, -18)
  c.rotate((index % 3 === 0 ? -0.3 : 0.06) + sin(phase * 0.75) * 0.06)
  shape(c, 'M-12 10 Q-22 -8 -19 -25 L-4 -38 Q4 -18 13 -9 L8 -1Z', fur)
  shape(c, 'M-12 10 Q-22 -1 -19 -24 L-12 -21 Q-13 -6 -3 2Z', gold)
  line(c, 'M-7 -16 Q-9 -11 -1 -8 M-8 -11 Q-9 -6 -2 -4', dark + '65', 1.3)
  c.translate(-9, -32 + chin)
  c.rotate(0.14 * sin(phase * 0.56))
  oval(c, 0, 0, 16, 15, fur)
  oval(c, 11, 0, 3.8, 5.1, dark, 0.31)
  line(c, 'M-12 -8 Q-6 -16 2 -13', gold, 2)
  oval(c, -14, 5, 12, 8, gold, -0.3)
  oval(c, -23, 2, 4.2, 2.7, '#242432')
  line(c, 'M-22 4 Q-20 11 -14 7', '#523833', 1.4)
  if ((seconds + index * 3) % 6 < 0.27 || index % 4 === 2) {
    line(c, 'M-9 -3 q4 4 7 0', '#252738', 2.2)
  } else {
    oval(c, -6, -3, 3.6, 4, '#1c2531')
    oval(c, -7, -4, 1.15, 1.15, '#fff5d5')
  }
  for (let i = 0; i < 3; i++) line(c, `M-14 ${5 + 2 * i} l-18 ${-1 + i * 3}`, '#fff2c9', 1)
  c.restore()
}

const spots = [
  [460, 305, 1.22, 1],
  [295, 297, 1, -1],
  [647, 287, 0.92, 1],
  [550, 289, 0.68, -1],
  [765, 303, 0.92, 1],
  [205, 303, 0.74, 1],
  [348, 379, 1.3, -1],
  [613, 371, 1.36, 1],
  [479, 382, 0.9, 1],
]
const order = [3, 2, 1, 5, 4, 0, 7, 6, 8]

function paintShore(c, state, time, still) {
  c.clearRect(0, 0, W, H)
  for (let i = 0; i < 16; i++) {
    const x = ((i * 163.3) % 960) + sin(time * 0.65 + i) * 14
    const y = 178 + ((i * 13) % 56) + sin(time + i) * 1.5
    line(c, `M${x} ${y} q13 -2 31 0`, '#f1ffee99', 2.2)
  }
  c.save()
  const drift = still ? 0 : sin(time * 0.57) * 3 + 5 * sin(time * 0.158)
  c.translate(0, drift)
  const foam = 'M-10 253 Q166 210 350 229 Q543 213 688 235 Q891 202 977 238'
  line(c, foam, '#fefff293', 15)
  line(c, foam, '#eaffe9', 5)
  c.translate(0, -17)
  line(c, foam, '#e7ffef64', 3)
  c.restore()
  beach(c)
  for (const i of order) {
    if (i >= state.visitors) continue
    const [x, y, size, face] = spots[i]
    c.save()
    c.translate(x, y)
    c.scale(size * face, size)
    lion(c, i, time)
    c.restore()
  }
  foreground(c, state.levels)
}

/** Reuse the reviewed Phaser 4 bundle on this origin. There are no external loaders. */
export function render(Phaser, getState, motion, ready) {
  class Bay extends Phaser.Scene {
    create() {
      const sky = this.textures.createCanvas('bay-sky', W, H)
      backdrop(sky.getContext())
      sky.refresh()
      this.add.image(0, 0, 'bay-sky').setOrigin(0)
      this.texture = this.textures.createCanvas('bay-shore', W, H)
      this.add.image(0, 0, 'bay-shore').setOrigin(0)
      this.timeAtBay = 0
      this.last = ''
      this.paint(0)
      ready()
    }
    update(_time, delta) {
      this.paint(delta)
    }
    paint(delta) {
      const s = getState()
      const still = motion.matches || s.paused || s.visitors === spots.length || document.hidden
      const key = [s.visitors, ...s.levels, still].join('-')
      if (still && this.last === key) return
      this.last = key
      if (!still) this.timeAtBay += Math.min(delta, 100) / 1000
      paintShore(this.texture.getContext(), s, motion.matches ? 0 : this.timeAtBay, motion.matches)
      this.texture.refresh()
    }
  }
  return new Phaser.Game({
    type: Phaser.CANVAS,
    parent: 'bay',
    width: W,
    height: H,
    backgroundColor: '#90c7d1',
    banner: false,
    scene: [Bay],
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    audio: { noAudio: true },
    fps: { target: 24, limit: 24 },
    input: { keyboard: false, mouse: false, touch: false, gamepad: false },
  })
}

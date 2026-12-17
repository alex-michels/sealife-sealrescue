// game.js (ESM entrypoint)
import { BAL, STAR, recomputeBalance, computeWorld } from './core/balance.js'
import { ROUND_MS, stepSeal, spawnTick } from './core/sim.js'
import { attachPointer, attachKeyboard } from './core/input.js'
import {
  initScenery,
  drawBackground,
  initBorder,
  drawDeepBackdrop,
  drawBorderBack,
  drawBorderFront,
  initBackdrop,
  isBackdropActive,
  drawBackdropFullscreen,
  drawWaterGradient,
} from './render/scenery.js'
import {
  PREY,
  updatePrey,
  drawPrey,
  scheduleStar,
  rotateRound,
  resetSpawnState,
} from './entities/prey.js'
import { makeSeal } from './entities/seal.js'
import { leaderboard, startRound } from './core/leaderboard.js'
import {
  SPRINT_MS,
  CHAIN_MS,
  recordCatch,
  newHunt,
  friendScore,
  raceTarget,
  chaseGoal,
  elapsedAt,
  paceAgainst,
  levelFor,
} from './core/hunt.js'
import {
  profile,
  preview,
  showLog,
  goalText,
  renderPace,
  renderRace,
  renderSplits,
} from './render/progress.js'
import { createFeedback } from './render/feedback.js'

const { sin, cos, PI } = Math
const t = (key, vars) => window.SealI18n.t(key, vars)
const GAME_SLUG = 'seal-the-hunter'
const STANDALONE = window.SealI18n.standalone
// ——— DOM/Canvas
const CANVAS = document.getElementById('game')
const CTX = CANVAS.getContext('2d', { alpha: false })
const DPR = Math.max(1, Math.min(2, window.devicePixelRatio || 1))
const PREFERS_REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)')

const GAME_DURATION = ROUND_MS
// SH-14: standalone-заглушка «Coming soon» (админ-тумблер games.standaloneComingSoon).
// active выставляется ТОЛЬКО в enterPlaceholder() до возможности старта игры.
const PLACEHOLDER = { active: false }
const WORLD = { w: 0, h: 0 }
// Viewport mapping: logical world → display (CSS px). Letterboxed on extreme aspects.
const VIEW = { scale: 1, ox: 0, oy: 0, dispW: 0, dispH: 0 }
const STATE = { running: false, over: false, paused: false }

const POINTER = { x: 0, y: 0, active: false }

// — Dev FPS check: rolling FPS + frame WORK time (ms in update+draw) exposed as window.__fps /
// window.__frameMs; on-screen readout only with ?fps=1. workMs is the true render cost — if it's far
// below 16.7 ms while fps sits ~60, the cap is vsync (display refresh), not a slowdown.
const SHOW_FPS = new URLSearchParams(location.search).get('fps') === '1'
const FPS = { frames: 0, acc: 0, value: 0, workAcc: 0, workMs: 0 }

const FX = { enabled: true }
try {
  FX.enabled = localStorage.getItem('seal_hunt_sound') !== '0'
} catch {
  /* tab only */
}
let audioCtx = null
let audioReady = false

async function initAudio() {
  if (audioReady || !FX.enabled) return
  try {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext
      audioCtx = new AC({ latencyHint: 'interactive' })
    }
    // Some browsers need an explicit resume() within a gesture
    if (audioCtx.state === 'suspended') await audioCtx.resume()

    // Warm up: start/stop a nearly silent node so the graph is “hot”
    const o = audioCtx.createOscillator()
    const g = audioCtx.createGain()
    g.gain.value = 0.00001 // effectively silent
    o.connect(g)
    g.connect(audioCtx.destination)
    o.start()
    o.stop(audioCtx.currentTime + 0.05)

    audioReady = true
  } catch {}
}

function pop() {
  if (!FX.enabled) return
  // If not warmed yet, do it asynchronously and fire the pop next tick
  if (!audioReady) return
  try {
    const ctx = audioCtx
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = 'sine'
    o.frequency.value = 620 + Math.min(hunt.chain, 10) * 34
    g.gain.value = 0.12
    o.connect(g)
    g.connect(ctx.destination)
    const t0 = ctx.currentTime
    o.start(t0)
    o.frequency.exponentialRampToValueAtTime(120, t0 + 0.12)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12)
    o.stop(t0 + 0.13)
  } catch {}
}

// ⚡ «Вуаля» — магический звук поимки молниевой звезды (SH-13). Пикап-практика: у редкого
// баффа СВОЙ звук, не обычный pop, — сигнал «произошло волшебство». Рецепт: быстрое
// восходящее арпеджио (пентатоника — «взмах палочки») + высокий колокольчик-шиммер сверху.
// Детерминирован (без Math.random) и короткий (~0.6 с), чтобы не перекрывать игру.
function magic() {
  if (!FX.enabled) return
  if (!audioReady) return
  try {
    const ctx = audioCtx
    const t0 = ctx.currentTime
    const out = ctx.createGain()
    out.gain.value = 0.16
    out.connect(ctx.destination)
    // 1) взмах: четыре ноты вверх (C6 E6 G6 C7), треугольник — мягкое «фейри»-звучание
    const notes = [1046.5, 1318.5, 1568.0, 2093.0]
    notes.forEach((freq, i) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'triangle'
      o.frequency.value = freq
      const at = t0 + i * 0.07
      g.gain.setValueAtTime(0.0001, at)
      g.gain.exponentialRampToValueAtTime(0.5, at + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.28)
      o.connect(g)
      g.connect(out)
      o.start(at)
      o.stop(at + 0.3)
    })
    // 2) шиммер: высокий «колокольчик» с лёгким глиссандо вверх — послевкусие волшебства
    const s = ctx.createOscillator()
    const sg = ctx.createGain()
    s.type = 'sine'
    s.frequency.setValueAtTime(2637, t0 + 0.16) // E7
    s.frequency.exponentialRampToValueAtTime(4186, t0 + 0.5) // → C8
    sg.gain.setValueAtTime(0.0001, t0 + 0.16)
    sg.gain.exponentialRampToValueAtTime(0.22, t0 + 0.2)
    sg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.62)
    s.connect(sg)
    sg.connect(out)
    s.start(t0 + 0.16)
    s.stop(t0 + 0.65)
  } catch {}
}

// ——— Helpers

function makeSpots(seed = 1, count = 28) {
  let x = seed
  const rnd = () => ((x = (x * 1664525 + 1013904223) % 2 ** 32), x / 2 ** 32)
  const arr = []
  for (let i = 0; i < count; i++) {
    const rx = rnd() * 1.6 - 0.8,
      ry = rnd() * 1.2 - 0.6,
      r = 0.05 + rnd() * 0.08
    arr.push({ rx, ry, r, a: 0.45 + rnd() * 0.25 })
  }
  return arr
}

// ——— Seal
const seal = makeSeal(makeSpots)

// ——— Resize + scenery
// The water and vegetation drift much more slowly than a chase. Reuse an opaque
// frame between scenery updates, with a separate pixel budget for this soft layer.
const water = document.createElement('canvas')
const waterCtx = water.getContext('2d', { alpha: false })
let waterScale = 1
let waterTime = -Infinity
let waterHz = 15
let waterReduced = false
let waterBackdrop = false

function drawWater(t, reduced, hasBorder) {
  const bd = isBackdropActive(WORLD)
  if (
    waterReduced !== reduced ||
    waterBackdrop !== bd ||
    waterTime === -Infinity ||
    (!reduced && t - waterTime >= 1 / waterHz)
  ) {
    const dt = waterTime === -Infinity ? 0 : Math.min(0.25, t - waterTime)
    waterTime = t
    waterReduced = reduced
    waterBackdrop = bd
    waterCtx.setTransform(waterScale, 0, 0, waterScale, 0, 0)
    if (bd) drawBackdropFullscreen(waterCtx, VIEW, WORLD, waterScale, !hasBorder)
    else drawDeepBackdrop(waterCtx, VIEW)
    if (hasBorder) drawBorderBack(waterCtx, VIEW, WORLD, t, reduced, bd)
    if (bd && hasBorder) drawWaterGradient(waterCtx, VIEW)
    waterCtx.translate(VIEW.ox, VIEW.oy)
    waterCtx.scale(VIEW.scale, VIEW.scale)
    const bottomExtra = bd && VIEW.oy > 0.5 ? VIEW.oy / VIEW.scale : 0
    drawBackground(waterCtx, WORLD, t, reduced, bottomExtra, dt)
  }
  CTX.save()
  CTX.resetTransform()
  CTX.drawImage(water, 0, 0, CANVAS.width, CANVAS.height)
  CTX.restore()
}

function applyWorldTransform() {
  // Map logical world units → display px (scaled + centered), times DPR for crispness.
  CTX.setTransform(VIEW.scale * DPR, 0, 0, VIEW.scale * DPR, VIEW.ox * DPR, VIEW.oy * DPR)
}

function resize() {
  // read the CSS size (style.css already sets 100vw/100vh)
  const cssW = CANVAS.clientWidth || window.innerWidth
  const cssH = CANVAS.clientHeight || window.innerHeight
  VIEW.dispW = cssW
  VIEW.dispH = cssH

  // Фиксированное поле (SH-12): 960×540 в ландшафте / 540×960 в портрете — у всех одинаковый
  // мир («равный горизонт», как у Seal Run). См. core/balance.js.
  const world = computeWorld(cssW, cssH)
  if (WORLD.w && WORLD.w !== world.w) {
    // Orientation changed. Rotate the old fixed-size field before using its new dimensions.
    rotateRound(WORLD, STATE.running || STATE.over ? seal : null)
    feedback.reset()
    releasePointer()
  }
  WORLD.w = world.w
  WORLD.h = world.h

  // Contain-fit поля в экран; остаток (любая ось) одевается диегетическим бордюром
  // (render/scenery.js: initBorder ветвится по РЕАЛЬНЫМ зазорам ox/oy, не по ориентации).
  VIEW.scale = Math.min(cssW / WORLD.w, cssH / WORLD.h)
  VIEW.ox = (cssW - WORLD.w * VIEW.scale) / 2
  VIEW.oy = (cssH - WORLD.h * VIEW.scale) / 2

  // set the backing store size for high-DPI rendering
  CANVAS.width = Math.floor(cssW * DPR)
  CANVAS.height = Math.floor(cssH * DPR)
  applyWorldTransform()
  waterScale = Math.min(DPR, Math.sqrt(1200000 / Math.max(1, cssW * cssH)))
  water.width = Math.max(1, Math.round(cssW * waterScale))
  water.height = Math.max(1, Math.round(cssH * waterScale))
  waterTime = -Infinity

  recomputeBalance(WORLD.w, WORLD.h)
  initScenery(WORLD, CTX)
  initBorder(VIEW, WORLD, CTX)
}

// Convert a canvas-relative point (CSS px) into logical world coordinates.
function toLogical(p) {
  return { x: (p.x - VIEW.ox) / VIEW.scale, y: (p.y - VIEW.oy) / VIEW.scale }
}

// Coalesce resize, fullscreen and resume into a single frame, even when they coincide.
let frameId = null,
  resizePending = false
function requestFrame() {
  if (frameId === null) frameId = requestAnimationFrame(loop)
}
function requestResize() {
  resizePending = true
  requestFrame()
}
window.addEventListener('resize', requestResize, { passive: true })
document.addEventListener('fullscreenchange', requestResize)
// An iframe can dispatch resize before its canvas has the new CSS dimensions.
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => {
    if (CANVAS.clientWidth !== VIEW.dispW || CANVAS.clientHeight !== VIEW.dispH) requestResize()
  }).observe(CANVAS)
}

resize()

// Start loading the optional static backdrop image (best-effort; procedural scene until ready).
initBackdrop()

// ——— Input
const releasePointer = attachPointer(
  CANVAS,
  (p) => {
    const q = toLogical(p)
    POINTER.x = q.x
    POINTER.y = q.y
  },
  (p) => {
    const q = toLogical(p)
    POINTER.active = true
    POINTER.x = q.x
    POINTER.y = q.y
  },
  () => {
    POINTER.active = false
  },
)
// Keyboard (Arrow keys + WASD), shared handler from input.js
const KB = attachKeyboard(window)
function clearInput() {
  releasePointer()
  KB.reset()
}
window.addEventListener('blur', clearInput)

// SH-15. Gameplay never waits on the leaderboard or a storage permission.
const $ = (id) => document.getElementById(id)
const challenges = new URLSearchParams(location.search).getAll('s')
const friend = challenges.length === 1 ? friendScore(challenges[0]) : null
const panel = $('panel')
const play = $('btnAgain')
const pause = $('btnPause')
const time = $('time')
const score = $('score')
const overlay = $('overlay')
const hud = $('hud')
const feedback = createFeedback()
let hunt = newHunt(Date.now())
let standings = null
// Tab-only replay. Neither the catch timeline nor unconfirmed scores are persisted.
let bestRun = null
let priorRun = null
let dailyBest = null
let chosen =
  friend == null ? null : { kind: 'friend', goal: chaseGoal(friend), match: friend === 188 }
let target = null
let startingLevel = 0
let pace = null
let ticket
let lastTime = 0,
  timeLeft = ROUND_MS,
  ticks = 0,
  spawnTimer = 0,
  accumulator = 0
const touch = window.matchMedia('(pointer: coarse)')
const board = leaderboard($('board'), acceptStandings, pickRival, lateReceipt)

function acceptStandings(data) {
  if (Date.parse(data.resetAt) <= Date.now()) return
  if (
    data.season === standings?.season &&
    data.player?.alias === standings?.player?.alias &&
    data.personalBest < standings?.personalBest
  )
    return
  standings = data
  renderMenu()
  if (panel.open && !$('logbook').hidden) showLog(standings, dailyBest)
}

function lateReceipt(data) {
  // A replay can start before the previous ticket is acknowledged. Keep its best
  // but leave the current round's opponent, focus and result panel untouched.
  if (
    !(Date.parse(data.resetAt) > Date.now()) ||
    (standings && data.season !== standings.season) ||
    data.personalBest <= (standings?.personalBest ?? -1)
  )
    return
  standings = { ...data, improved: false }
  if (STATE.running) $('best').textContent = data.personalBest
  else if (!STATE.over) renderMenu()
}

function pickRival(player) {
  chosen = { kind: 'rival', player, goal: chaseGoal(player.score), resetAt: standings?.resetAt }
  if (panel.open) panel.close()
  renderMenu()
  play.focus({ preventScroll: true })
  overlay.scrollTop = 0
}

function nextRace() {
  if (Date.parse(chosen?.resetAt) <= Date.now()) chosen = null
  return raceTarget(chosen, standings, bestRun?.score)
}

function soundLabels() {
  for (const button of document.querySelectorAll('.sound')) {
    button.setAttribute('aria-pressed', String(FX.enabled))
    button.title = t(FX.enabled ? 'soundOn' : 'soundOff')
  }
}
for (const button of document.querySelectorAll('.sound')) {
  button.onclick = () => {
    FX.enabled = !FX.enabled
    try {
      localStorage.setItem('seal_hunt_sound', FX.enabled ? '1' : '0')
    } catch {
      /* tab only */
    }
    if (FX.enabled) initAudio()
    soundLabels()
  }
}

function timeToReset(expires) {
  const minutes = Math.max(0, Math.ceil((expires - Date.now()) / 60000))
  return t('refresh', {
    time: [Math.floor(minutes / 60), minutes % 60].map((n) => String(n).padStart(2, '0')).join(':'),
  })
}
function sprintOver() {
  return (
    hunt.task.key === 'sprint' && (STATE.running || STATE.over) && ROUND_MS - timeLeft >= SPRINT_MS
  )
}
function taskText(run = hunt) {
  const { task, medals } = run
  if (medals === 3) return t('completed')
  if (sprintOver()) return t('sprintResult', { n: run.progress })
  return t(task.key, { n: task.goals[medals] })
}

function renderDaily() {
  const run = !STATE.over && dailyBest?.task.expires === hunt.task.expires ? dailyBest : hunt
  const { task, medals, progress } = run
  $('dailyTimer').textContent = STATE.over
    ? progress + ' / ' + task.goals[2]
    : timeToReset(task.expires)
  $('dailyTask').textContent = taskText(run)
  $('tomorrow').hidden = !(STATE.over || medals === 3)
  $('tomorrow').textContent = preview(task)
  $('daily').dataset.medal = medals
  const row = $('medals')
  row.replaceChildren()
  task.goals.forEach((value, i) => {
    const level = document.createElement('span')
    level.textContent = (medals > i ? '✓ ' : '') + t('medal' + (i + 1)) + ' ' + value
    level.classList.toggle('earned', medals > i)
    row.append(level)
  })
}

function verdict(promoted, level) {
  const win = hunt.score >= target.goal
  if (target.kind === 'rival' || target.kind === 'friend') {
    if (!win) return t('short', { n: target.goal - hunt.score })
    return t(target.match ? 'tie' : 'beat')
  }
  if (promoted) return t('promoted', { title: t('tier' + level) })
  if (standings?.improved && hunt.score > 0) return t('personal')
  if (priorRun && hunt.score > priorRun.score) return t('tabRecord')
  return t(win ? 'reached' : 'result')
}

function renderMenu() {
  if (STATE.running) return
  const over = STATE.over
  overlay.classList.toggle('result', over)
  document.querySelector('.results').hidden = $('splits').hidden = !over
  $('ranks').hidden = over
  $('btnShareEnd').hidden = $('backHome').hidden = !over
  play.querySelector('span').textContent = t(over ? 'btnAgain' : 'btnPlay')
  const next = nextRace()
  const level = levelFor(standings?.personalBest)
  const promoted = over && standings?.improved && level > startingLevel
  overlay.classList.toggle('promoted', !!promoted)
  profile(standings, bestRun?.score)
  $('dropTarget').hidden = !chosen
  $('targetText').textContent = goalText(next)
  $('targetStrip').classList.toggle('selected', !!chosen)
  if (over) {
    $('resultScore').textContent = hunt.score
    $('stats').textContent = t('stats', { chain: hunt.longest, kinds: hunt.kinds.size })
    $('verdict').textContent = verdict(promoted, level)
    renderSplits(hunt, priorRun)
  } else {
    $('message').textContent =
      chosen?.kind === 'friend'
        ? chosen.match
          ? t('match')
          : t('friend', { n: friend })
        : t(touch.matches ? 'quickTouch' : 'quickIntro')
  }
  renderDaily()
  soundLabels()
  for (const button of document.querySelectorAll('.lang-btn')) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === window.SealI18n.lang))
  }
  for (const link of document.querySelectorAll('[data-legal]')) {
    link.href = '/' + window.SealI18n.lang + '/' + link.dataset.legal
  }
}

function showPanel(kind) {
  $('instructions').hidden = kind !== 'how'
  $('logbook').hidden = kind !== 'log'
  if (kind === 'log') showLog(standings, dailyBest)
  $('panelBoard').hidden = kind !== 'ranks'
  $('manualShare').hidden = kind !== 'copyShare'
  $('panelTitle').textContent = t(kind === 'ranks' ? 'pick' : kind)
  panel.showModal()
  if (kind === 'ranks') board.load()
}
$('profile').onclick = () => showPanel('log')
$('dropTarget').onclick = () => {
  chosen = null
  renderMenu()
  play.focus({ preventScroll: true })
}
$('helpBtn').onclick = () => showPanel('how')
$('ranks').onclick = () => showPanel('ranks')
$('closePanel').onclick = () => panel.close()
$('btnShareEnd').onclick = shareScore
$('backHome').onclick = home
$('quit').onclick = home
$('resume').onclick = () => setPaused(false)
pause.onclick = () => setPaused(!STATE.paused)
play.onclick = startGame
if (STANDALONE) {
  $('langSwitch').hidden = document.querySelector('footer').hidden = false
  for (const button of document.querySelectorAll('.lang-btn')) {
    button.onclick = () => window.SealI18n.setLang(button.dataset.lang, true)
  }
}
window.SealI18n.onLangChange(() => {
  renderMenu()
  board.render(true)
})
function home() {
  STATE.running = STATE.paused = STATE.over = false
  clearInput()
  hud.hidden = $('pauseScreen').hidden = true
  $('panelBoard').append($('board'))
  hunt = newHunt(Date.now())
  overlay.hidden = false
  overlay.scrollTop = 0
  renderMenu()
  board.load()
  play.focus({ preventScroll: true })
}
function openMenu() {
  overlay.hidden = false
  renderMenu()
  board.load()
  setInterval(() => {
    if (STATE.running || STATE.over || document.hidden) return
    if (Date.now() >= hunt.task.expires) {
      hunt = newHunt(Date.now())
      if (Date.parse(standings?.resetAt) <= Date.now()) standings = null
      renderMenu()
      board.load()
    } else $('dailyTimer').textContent = timeToReset(hunt.task.expires)
  }, 15000)
}
function setPaused(paused) {
  if (!STATE.running || STATE.paused === paused) return
  STATE.paused = paused
  clearInput()
  $('pauseScreen').hidden = !paused
  hud.classList.toggle('is-paused', paused)
  pause.querySelector('use').setAttribute('href', paused ? '#play' : '#pause')
  pause.setAttribute('aria-pressed', String(paused))
  pause.querySelector('span').textContent = t(paused ? 'btnResume' : 'btnPause')
  if (paused) {
    $('pauseGoal').textContent = taskText()
    $('resume').focus({ preventScroll: true })
  } else {
    CANVAS.focus({ preventScroll: true })
    lastTime = performance.now()
    requestFrame()
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) setPaused(true)
})
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && panel.open) {
    e.preventDefault()
    panel.close()
    return
  }
  if (!STATE.running || e.altKey || e.ctrlKey || e.metaKey) return
  if (!e.repeat && (e.code === 'KeyP' || (e.key === 'Escape' && !STATE.paused))) {
    e.preventDefault()
    setPaused(!STATE.paused)
  }
  if (!STATE.paused && e.key.startsWith('Arrow')) e.preventDefault()
})

function liveStatus() {
  const { goals } = hunt.task
  $('liveGoal').textContent =
    taskText() +
    (hunt.medals < 3 && !sprintOver() ? ' · ' + hunt.progress + '/' + goals[hunt.medals] : '')
  $('liveChain').hidden = hunt.chain < 2
  $('liveChain').textContent = t('streak', { n: hunt.chain })
  renderRace(target, hunt.score)
}

function startGame() {
  if (PLACEHOLDER.active || STATE.running || overlay.hidden) return
  initAudio()
  STATE.running = true
  STATE.paused = STATE.over = false
  overlay.hidden = true
  pause.querySelector('use').setAttribute('href', '#pause')
  hud.hidden = false
  board.clear()
  if (Date.parse(standings?.resetAt) <= Date.now()) standings = null
  if (standings) standings.improved = false
  startingLevel = levelFor(standings?.personalBest)
  target = nextRace()
  priorRun = bestRun
  pace = priorRun ? paceAgainst(priorRun.timeline) : null
  renderPace(pace ? 0 : null)
  $('steerHint').textContent = t(touch.matches ? 'touchSteer' : 'steer')
  $('steerHint').hidden = !!bestRun
  ticket = startRound()
  hunt = newHunt(Date.now())
  $('best').textContent = standings?.personalBest ?? '–'
  pause.setAttribute('aria-pressed', 'false')
  pause.querySelector('span').textContent = t('btnPause')
  score.textContent = '0'
  time.textContent = '60'
  hud.classList.remove('urgent', 'is-paused')
  $('timeBar').style.transform = 'scaleX(1)'
  timeLeft = ROUND_MS
  ticks = spawnTimer = accumulator = PREY.length = 0
  resetSpawnState()
  feedback.reset()
  scheduleStar(WORLD)
  recomputeBalance(WORLD.w, WORLD.h)
  seal.maxSpeed = BAL.sealSpeed
  seal.accel = BAL.sealAccel
  seal.buffT = seal.vx = seal.vy = 0
  seal.x = seal.px = WORLD.w * 0.3
  seal.y = seal.py = WORLD.h * 0.5
  seal.resetPose()
  clearInput()
  liveStatus()
  CANVAS.focus({ preventScroll: true })
  lastTime = performance.now()
  requestFrame()
}

function endGame() {
  STATE.running = false
  STATE.over = true
  clearInput()
  if (!bestRun || hunt.score > bestRun.score) bestRun = hunt
  if (dailyBest?.task.expires !== hunt.task.expires || hunt.progress > dailyBest.progress)
    dailyBest = hunt
  if (hunt.score >= target.goal) chosen = null
  toast('')
  hud.hidden = true
  overlay.hidden = false
  overlay.scrollTop = 0
  $('resultBoard').append($('board'))
  renderMenu()
  board.load({ ticket, score: hunt.score })
  play.focus({ preventScroll: true })
}
// ——— SH-14: kill-switch standalone-версии. Только standalone (игра открыта прямым URL):
// во фрейме sealife.* игра живёт всегда. Сигнал заглушки — ТОЛЬКО явный
// `standalone:false` от /api/game-config; сетевые ошибки/таймаут → fail-open (игра).
async function fetchStandaloneAllowed() {
  try {
    const ctl = new AbortController()
    const to = setTimeout(() => ctl.abort(), 2500)
    const r = await fetch('/api/game-config?game=' + encodeURIComponent(GAME_SLUG), {
      signal: ctl.signal,
    })
    clearTimeout(to)
    if (!r.ok) return true
    const j = await r.json()
    return !(j && j.standalone === false)
  } catch {
    return true
  }
}

// Attract-режим заглушки: фон и добыча живут (spawnTick+updatePrey — тот же сим, что в игре),
// тюленя нет — «ловца» подменяет точка далеко за полем, так что рыба не пугается и не ловится.
// Ни таймера, ни очков, ни имён: update() не зовётся, HUD/оверлей погашены CSS.
function enterPlaceholder() {
  PLACEHOLDER.active = true
  window.__placeholder = true // e2e-ручка (game-placeholder.e2e.spec.ts)
  document.body.classList.add('placeholder')
  overlay.hidden = true
  document.getElementById('comingSoon').hidden = false
  recomputeBalance(WORLD.w, WORLD.h)
  const ghost = { x: -1e6, y: -1e6, r: 0.001, vx: 0, vy: 0, buffT: 0 }
  let last = performance.now(),
    spawnT = 0
  const tick = () => {
    const now = performance.now()
    const dt = Math.min((now - last) / 1000, 0.033)
    last = now
    // Плотность середины раунда; расписание звезды не заводим — только обычная рыба.
    spawnT = spawnTick(spawnT, dt, GAME_DURATION * 0.5, WORLD)
    updatePrey(dt, ghost, WORLD, () => {})
    window.__preyCount = PREY.length // e2e-ручка
    drawFrame(dt)
    requestAnimationFrame(tick)
  }
  tick()
}

if (STANDALONE) {
  // Вуаль до решения (тот же тик, что показ оверлея, — меню не мигает перед заглушкой).

  fetchStandaloneAllowed().then((allowed) => {
    document.body.classList.remove('cfg-pending')
    if (!allowed) enterPlaceholder()
    else openMenu()
  })
} else {
  document.body.classList.remove('cfg-pending')
  openMenu()
}
function loop() {
  frameId = null
  if (resizePending) {
    resizePending = false
    resize()
    // Changing the backing dimensions clears the canvas, including while paused.
    if (STATE.paused) drawFrame(0)
  }
  if (!STATE.running || STATE.paused) return
  const now = performance.now()
  const rawDt = (now - lastTime) / 1000
  lastTime = now
  const dt = Math.min(rawDt, 0.25)
  const w0 = performance.now()
  // Same 60 Hz simulation as the fairness harness, decoupled from display refresh.
  accumulator += dt
  while (STATE.running && accumulator + 1e-10 >= 1 / 60) {
    update(1 / 60)
    accumulator -= 1 / 60
  }
  $('timeBar').style.transform = 'scaleX(' + Math.max(0, timeLeft / ROUND_MS) + ')'
  drawFrame(dt)
  FPS.workAcc += performance.now() - w0 // real work this frame (ms), independent of vsync
  // FPS over the real frame delta (before the sim dt clamp); refresh ~2×/s.
  FPS.frames++
  FPS.acc += rawDt
  if (FPS.acc >= 0.5) {
    FPS.value = Math.round(FPS.frames / FPS.acc)
    FPS.workMs = FPS.workAcc / FPS.frames
    // On slow renderers, spend fewer frames repainting the full-screen reef.
    // Hysteresis keeps the cadence steady. Boat, waves and animals stay live.
    if (FPS.value < 42) waterHz = 6
    else if (FPS.value >= 54 && FPS.workMs < 7) waterHz = 15
    window.__fps = FPS.value
    window.__frameMs = Math.round(FPS.workMs * 10) / 10
    FPS.frames = 0
    FPS.acc = 0
    FPS.workAcc = 0
  }
  if (STATE.running) requestFrame()
}

function update(dt) {
  const elapsed = elapsedAt(++ticks)
  timeLeft = ROUND_MS - elapsed
  const seconds = Math.ceil(timeLeft / 1000)
  if (Number(time.textContent) !== seconds) {
    time.textContent = seconds
    if (pace) renderPace(hunt.score - pace(elapsed))
    if (seconds <= 55) $('steerHint').hidden = true
    if (seconds === (ROUND_MS - SPRINT_MS) / 1000 && sprintOver()) liveStatus()
    hud.classList.toggle('urgent', seconds <= 10)
  }
  if (hunt.chain && elapsed - hunt.last > CHAIN_MS) {
    hunt.chain = 0
    $('liveChain').hidden = true
  }
  spawnTimer = spawnTick(spawnTimer, dt, timeLeft, WORLD)
  const ks = KB.state
  const kx = Number(ks.right) - Number(ks.left)
  const ky = Number(ks.down) - Number(ks.up)
  if ((kx || ky || POINTER.active) && !$('steerHint').hidden) $('steerHint').hidden = true
  stepSeal(seal, { px: POINTER.x, py: POINTER.y, active: POINTER.active, kx, ky }, dt, WORLD)
  seal.swim(dt, POINTER.active || kx || ky)
  updatePrey(dt, seal, WORLD, (f) => {
    const medals = hunt.medals
    const points = recordCatch(hunt, f.sp, elapsed)
    seal.bite = 0.17
    feedback.catchAt(f.x, f.y, points, hunt.chain)
    score.textContent = hunt.score
    liveStatus()
    if (pace) renderPace(hunt.score - pace(elapsed))
    if (hunt.score >= target.goal && hunt.score - points < target.goal) toast(t('reached'))
    else if (hunt.medals > medals) toast('✓ ' + t('medal' + hunt.medals))
    if (f.sp.lightning || hunt.medals > medals) magic()
    else pop()
  })
  if (timeLeft <= 0) endGame()
}

// Dim only the part of the HUD over the seal. No per-frame layout reads and
// no moving hit targets. Pausing, hovering or focusing restores the controls.
function clearSightline() {
  const x = VIEW.ox + seal.x * VIEW.scale
  const y = VIEW.oy + seal.y * VIEW.scale
  const radius = seal.r * VIEW.scale * 1.65
  const width = VIEW.dispW
  const nearTop = y < 62 + radius
  hud.classList.toggle('under-stats', nearTop && x < radius + Math.max(200, width * 0.25))
  hud.classList.toggle('under-tools', nearTop && x > width - 122 - radius)
  hud.classList.toggle(
    'under-goal',
    width <= 850
      ? y < 100 + radius && x < radius + 280
      : y < 75 + radius && Math.abs(x - width / 2) < radius + width * 0.14,
  )
  hud.classList.toggle(
    'under-task',
    y > VIEW.dispH - 45 - radius && Math.abs(x - width / 2) < 210 + radius,
  )
}

function drawFrame(dt) {
  const reduced = PREFERS_REDUCED.matches
  const t = performance.now() / 1000

  const hasBorder = VIEW.ox > 0.5 || VIEW.oy > 0.5
  drawWater(t, reduced, hasBorder)
  // Видимая поверхность над полем (верхний бордюр = воздух): добыча клипается по ватерлинии и
  // фейдится, «ныряя» под воду (drawPrey), а рябь маркирует пересечение. Рыба не «летит» в воздух
  // и не рисуется ловимым фантомом под водой. Рендер-only: физика/спавн/кулл/поимка не меняются.
  const surf = VIEW.oy > 0.5 ? { ripples: true } : null
  drawPrey(CTX, WORLD, surf, reduced)
  if (!PLACEHOLDER.active) {
    clearSightline()
    // Ease the sprite inward when the nose reaches an edge. The jaw stays over
    // the catch circle and the simulation still reaches exactly the same prey.
    const inset = seal.r * 1.56
    const dx = Math.max(0, inset - seal.x) - Math.max(0, seal.x + inset - WORLD.w)
    const dy = Math.max(0, inset - seal.y) - Math.max(0, seal.y + inset - WORLD.h)
    CTX.save()
    CTX.translate(dx, dy)
    seal.draw(CTX, reduced)
    CTX.restore()
    feedback.draw(CTX, dt, WORLD, seal, POINTER, reduced)
  } // заглушка SH-14: рыба плавает, тюленя нет

  // ⚡ SH-13: аура баффа — видимая длительность эффекта (пикап-практика: игрок должен ВИДЕТЬ,
  // что бафф активен и когда кончится). Золотое кольцо тает вместе с остатком баффа;
  // при reduced-motion — статичное кольцо без вращения искр.
  if (seal.buffT > 0) {
    const k = Math.min(1, seal.buffT / STAR.buffSec) // 1 → 0 к концу баффа
    const rr = seal.r * 1.45
    CTX.save()
    CTX.translate(seal.x, seal.y)
    CTX.strokeStyle = 'rgba(255,232,122,' + (0.55 * k).toFixed(3) + ')'
    CTX.lineWidth = 3
    CTX.beginPath()
    CTX.arc(0, 0, rr, 0, PI * 2)
    CTX.stroke()
    CTX.strokeStyle = 'rgba(207,240,255,' + (0.7 * k).toFixed(3) + ')'
    CTX.lineWidth = 2
    CTX.lineCap = 'round'
    const spin = reduced ? 0 : t * 7
    for (let i = 0; i < 4; i++) {
      // четыре искровые чёрточки по кольцу
      const a = spin + i * (PI / 2)
      CTX.beginPath()
      CTX.moveTo(cos(a) * rr * 0.92, sin(a) * rr * 0.92)
      CTX.lineTo(cos(a) * rr * 1.14, sin(a) * rr * 1.14)
      CTX.stroke()
    }
    CTX.restore()
  }

  // Border layers IN FRONT of the field: side kelp walls, the wavy sea surface + vignette.
  if (hasBorder) {
    CTX.save()
    CTX.setTransform(DPR, 0, 0, DPR, 0, 0)
    drawBorderFront(CTX, VIEW, WORLD, t, reduced)
    CTX.restore()
  }

  if (!STATE.running && !PLACEHOLDER.active) {
    CTX.save()
    CTX.fillStyle = 'rgba(0,0,0,0.2)'
    CTX.fillRect(0, 0, WORLD.w, WORLD.h)
    CTX.restore()
  }

  if (SHOW_FPS) {
    // dev readout, bottom-left (clear of the HUD)
    CTX.save()
    CTX.setTransform(DPR, 0, 0, DPR, 0, 0)
    CTX.font = '600 13px ui-monospace, monospace'
    const y = VIEW.dispH - 10
    const txt = (FPS.value || '–') + ' fps · ' + (FPS.workMs ? FPS.workMs.toFixed(1) : '–') + ' ms'
    CTX.fillStyle = 'rgba(2,22,34,0.6)'
    CTX.fillRect(8, y - 15, 140, 20)
    // colour by the REAL work time (vsync-independent): green if comfortably under the 16.7ms budget
    CTX.fillStyle =
      FPS.workMs && FPS.workMs < 11 ? '#7CFC9A' : FPS.workMs < 16 ? '#FFD479' : '#FF7A6B'
    CTX.fillText(txt, 13, y)
    CTX.restore()
  }
}

async function shareScore() {
  // Embedded challenges stay playable when the standalone launch is disabled.
  const lang = window.SealI18n.lang
  const url = new URL(
    STANDALONE ? location.pathname : `/${lang}/games/${GAME_SLUG}`,
    location.origin,
  )
  if (STANDALONE) url.searchParams.set('lang', lang)
  url.searchParams.set('s', String(hunt.score))
  const data = {
    title: t('title'),
    text: hunt.score === 188 ? t('matchText') : t('shareText', { score: hunt.score }),
    url: url.href,
  }
  if (navigator.share) {
    try {
      await navigator.share(data)
      return
    } catch (e) {
      if (e.name === 'AbortError') return
    }
  }
  try {
    await navigator.clipboard.writeText(data.text + '\n' + data.url)
    toast(t('linkCopied'))
  } catch {
    const input = document.querySelector('#manualShare input')
    input.value = data.url
    showPanel('copyShare')
    input.select()
  }
}

let toastId
function toast(message) {
  clearTimeout(toastId)
  $('toast').textContent = message
  toastId = setTimeout(() => {
    $('toast').textContent = ''
  }, 1700)
}

// Offline support is optional in private windows and storage-restricted frames.
try {
  navigator.serviceWorker?.register('./sw.js').catch(() => {})
} catch {
  /* online only */
}

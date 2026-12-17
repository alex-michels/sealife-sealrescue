import { dailyHunt, levels, levelFor } from '../core/hunt.js'
import { displayName } from '../core/leaderboard.js'

const $ = (id) => document.getElementById(id)
const t = (key, vars) => window.SealI18n.t(key, vars)
const delta = (n) => (n > 0 ? '+' : '') + n
const svgNS = 'http://www.w3.org/2000/svg'

function crest(holder, level) {
  holder.className = 'crest tier' + level
  const svg = document.createElementNS(svgNS, 'svg')
  svg.setAttribute('viewBox', '0 0 48 52')
  svg.setAttribute('aria-hidden', 'true')
  for (const id of ['crest', 'tier' + level]) {
    const use = document.createElementNS(svgNS, 'use')
    use.setAttribute('href', '#' + id)
    if (id !== 'crest') {
      use.setAttribute('width', '26')
      use.setAttribute('height', '26')
      use.setAttribute('x', '11')
      use.setAttribute('y', '12')
    }
    svg.append(use)
  }
  holder.replaceChildren(svg)
}

export function preview(task) {
  return t('tomorrow', { task: describe(dailyHunt(task.expires)) })
}

function describe(task) {
  return t(task.key, { n: task.goals[0] })
}

export function profile(data, sessionBest) {
  const best = data?.personalBest
  const level = levelFor(best)
  crest($('myCrest'), level)
  $('hello').textContent = data?.player ? displayName(data.player) : t('guest')
  const record = $('record')
  record.textContent =
    best == null
      ? sessionBest == null
        ? t('log')
        : t('session', { n: sessionBest })
      : data.rank
        ? t('ranked', { rank: data.rank, score: best })
        : t('weeklyBest', { n: best })
  if (best != null) {
    const title = document.createElement('span')
    title.className = 'short-title'
    title.textContent = t('tier' + level) + ' · '
    record.prepend(title)
  }
}

export function showLog(data, daily) {
  const best = data?.personalBest ?? 0
  const level = levelFor(best)
  const next = levels[level + 1]
  crest($('bigCrest'), level)
  $('titleLevel').textContent = t('tier' + level) + ' · ' + t('pointsUnit', { n: best })
  $('nextLevel').textContent = next
    ? t('nextLevel', { n: next - best, level: t('tier' + (level + 1)) })
    : t('unlocked')
  $('levelFill').style.transform = 'scaleX(' + (next ? best / next : 1) + ')'
  const tiers = $('tiers')
  tiers.replaceChildren()
  levels.forEach((value, i) => {
    const item = document.createElement('li')
    const mark = document.createElement('span')
    crest(mark, i)
    const name = document.createElement('b')
    name.textContent = t('tier' + i)
    const count = document.createElement('span')
    count.textContent = (i <= level ? '✓ ' : '') + t('pointsUnit', { n: value })
    if (i === level) item.setAttribute('aria-current', 'step')
    item.append(mark, name, count)
    tiers.append(item)
  })
  const task = dailyHunt(Date.now())
  const lines = [t('today', { task: describe(task) })]
  if (daily?.task.expires === task.expires) lines.push(t('todayTab', { n: daily.progress }))
  lines.push(preview(task))
  $('previewTask').textContent = lines.join('\n')
}

export function goalText(target, compact = false) {
  if (target.kind === 'rival') {
    const name = displayName(target.player)
    return compact ? name : t('targetRival', { name, n: target.goal })
  }
  if (target.kind === 'level') {
    const level = t('tier' + target.level)
    return compact ? level : t('levelTarget', { level, n: target.goal })
  }
  if (target.kind === 'friend') {
    if (target.match) return t('match')
    return compact ? t('target', { n: target.goal - 1 }) : t('friendTarget', { n: target.goal })
  }
  return compact ? t('hudScoreTitle') : t('personalTarget', { n: target.goal })
}

export function renderRace(target, score) {
  const reached = score >= target.goal
  $('raceName').textContent = reached ? t('reached') : goalText(target, true)
  $('raceCount').textContent = score + ' / ' + target.goal
  $('raceFill').style.transform = 'scaleX(' + Math.min(1, score / target.goal) + ')'
  $('raceFill').classList.toggle('won', reached)
}

export function renderPace(difference) {
  $('paceDelta').hidden = difference === null
  if (difference !== null) {
    $('paceDelta').textContent = t('pace', { n: delta(difference) })
    $('paceDelta').classList.toggle('ahead', difference > 0)
  }
}

export function renderSplits(hunt, previous) {
  const maximum = Math.max(...hunt.splits, 1)
  $('personalDelta').textContent = previous
    ? t('splitDiff', { n: delta(hunt.score - previous.score) })
    : ''
  const list = $('intervals')
  list.replaceChildren()
  hunt.splits.forEach((n, i) => {
    const column = document.createElement('li')
    const label = t('interval', { start: i * 10, end: (i + 1) * 10, n })
    column.setAttribute('aria-label', label)
    column.title = label
    column.style.setProperty('--catch-height', (100 * n) / maximum + '%')
    column.classList.toggle('peak', maximum === n)
    column.textContent = n
    list.append(column)
  })
}

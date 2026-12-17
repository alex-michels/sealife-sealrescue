// The play ticket belongs to a single round. A late submission can never consume
// the next ticket, steal focus, or reopen a board after the player has restarted.
import { renderName } from './alias.js'
import { ROUND_MS } from './sim.js'

const slug = 'seal-the-hunter'
const url = '/api/leaderboard'
const limit = 500

async function request(path, options = {}, timeout = 8000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    const response = await fetch(url + path, {
      ...options,
      signal: controller.signal,
      cache: 'no-store',
    })
    if (!response.ok) throw new Error('Leaderboard ' + response.status)
    return await response.json()
  } finally {
    clearTimeout(timer)
  }
}

export async function startRound() {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const ticket = await request('/start?game=' + slug)
      if (ticket.token) return ticket
    } catch {
      /* Retry once. Play remains available offline. */
    }
  }
  return null
}

async function submitScore(ticket, score) {
  const issued = await ticket
  if (!issued) throw new Error('No play ticket')
  const { token, seed } = issued
  // Cold starts can delay the receipt. Replay is available throughout.
  return request(
    '',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ game: slug, token, seed, score, durationMs: ROUND_MS }),
    },
    25000,
  )
}

export function displayName(player) {
  const name = renderName(player.parts, window.SealI18n.lang)
  return player.suffix >= 2 ? name + ' ' + player.suffix : name
}

const fetchPage = (page) => request('?game=' + slug + '&page=' + page)
const t = (key, vars) => window.SealI18n.t(key, vars)
function el(tag, className, value) {
  const element = document.createElement(tag)
  element.className = className
  if (value != null) element.textContent = value
  return element
}

export function leaderboard(container, onUpdate, onPick, onReceipt) {
  let version = 0,
    current = null,
    loading = false,
    failed = false
  let pendingPage = false
  function clear() {
    version++
    current = null
    failed = loading = pendingPage = false
    container.replaceChildren()
    container.hidden = true
  }

  function render(center = false) {
    const oldScroll = container.querySelector('.lb-list')?.scrollTop ?? 0
    const heading = el('h3', 'lb-head', t('lbTitle'))
    container.replaceChildren(heading)
    if (failed) container.append(el('p', 'lb-off', t('unsaved')))
    if (loading) {
      container.append(el('p', 'lb-load', t('lbLoading')))
      return
    }
    if (!current) {
      const retry = el('button', 'lb-more', t('retry'))
      retry.onclick = () => load(null, failed)
      container.append(el('p', 'lb-off', t('lbOffline')), retry)
      return
    }
    const { top, total, player, hasMore, rank, percentile } = current
    heading.append(el('small', 'lb-note', t('lbPlayers', { n: total })))
    container.append(el('p', 'lb-reset', t('weeklyReset')))
    if (rank) container.append(el('p', 'lb-you', t('lbYouLine', { rank, total, pct: percentile })))
    const list = el('ol', 'lb-list')
    list.tabIndex = 0
    list.setAttribute('aria-description', t('rankKeys'))
    list.setAttribute('aria-label', t('lbTitle'))
    if (!top.length) list.append(el('li', 'lb-empty', t('lbEmpty')))
    for (const row of top) {
      const me = player && player.alias === row.alias
      const li = el('li', 'lb-row' + (me ? ' me' : ''))
      li.append(
        el('b', 'lb-rk', '#' + row.rank),
        el('span', 'lb-al', displayName(row) + (me ? t('me') : '')),
        el('b', 'lb-sc', row.score),
      )
      if (!me && row.score < 188 && onPick) {
        const label = t('selectRival', { name: displayName(row), n: row.score + 1 })
        const pick = el('button', 'lb-pick')
        pick.setAttribute('aria-label', label)
        pick.title = label
        pick.tabIndex = -1
        if (row.alias === current.rival?.alias) pick.classList.add('nearest')
        const ns = 'http://www.w3.org/2000/svg'
        const svg = document.createElementNS(ns, 'svg')
        const flag = document.createElementNS(ns, 'use')
        flag.setAttribute('href', '#flag')
        svg.append(flag)
        pick.append(svg)
        pick.onclick = () => onPick(row)
        li.append(pick)
      }
      list.append(li)
    }
    // One tab stop for the board. Arrows walk the flags in rank order.
    const flags = Array.from(list.querySelectorAll('.lb-pick'))
    if (flags.length) {
      list.onkeydown = (event) => {
        if (event.altKey || event.ctrlKey || event.metaKey) return
        const index = flags.indexOf(event.target)
        const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
        if (!step) return
        event.preventDefault()
        const start = index < 0 && step < 0 ? flags.length : index
        flags[Math.max(0, Math.min(flags.length - 1, start + step))].focus()
      }
    }
    container.append(list)
    const me = list.querySelector('.me')
    if (me && center) {
      list.scrollTop = me.offsetTop - (list.clientHeight - me.offsetHeight) / 2
    } else list.scrollTop = oldScroll
    if (hasMore && top.length < limit) {
      const more = el('button', 'lb-more', pendingPage ? t('lbLoading') : t('lbMore'))
      more.disabled = pendingPage
      more.onclick = async () => {
        const firstNew = current.top.length
        if (await appendPage(version)) {
          const next = container.querySelector('.lb-list')
          next.scrollTop = next.children[firstNew]?.offsetTop ?? next.scrollHeight
          next.focus({ preventScroll: true })
        }
      }
      container.append(more)
    }
  }

  async function appendPage(id) {
    if (pendingPage) return false
    pendingPage = true
    render()
    try {
      const more = await fetchPage(current.page + 1)
      if (id !== version) return false
      if (more.season !== current.season || more.page !== current.page + 1 || !more.top.length) {
        current.hasMore = false
        return false
      }
      current.top.push(...more.top)
      current.page = more.page
      current.hasMore = more.hasMore
      return true
    } catch {
      return false
    } finally {
      if (id === version) {
        pendingPage = false
        render()
      }
    }
  }

  async function load(round, unsaved = false) {
    clear()
    const id = version
    container.hidden = false
    failed = unsaved
    loading = true
    render()
    let data
    if (round) {
      try {
        const result = await submitScore(round.ticket, round.score)
        data = { ...result, player: result, personalBest: result.score }
        if (id !== version) {
          onReceipt?.(data)
          return
        }
      } catch {
        if (id !== version) return
        failed = true
      }
    }
    if (!data) {
      try {
        data = await fetchPage(1)
      } catch {
        /* Keep replay available. */
      }
    }
    if (id !== version) return
    current = Array.isArray(data?.top) ? data : null
    loading = false
    render(true)
    if (!current) return
    onUpdate(current)
    // Keep an accepted score visible even if a subsequent page request fails.
    while (current.hasMore && current.rank > current.top.length && current.top.length < limit) {
      if (!(await appendPage(id)) || id !== version) return
      render(true)
    }
  }
  return { clear, load, render }
}

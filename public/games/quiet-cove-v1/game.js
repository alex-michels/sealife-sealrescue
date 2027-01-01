import {
  arrivalTime,
  build,
  canBuild,
  capacity,
  ebb,
  goal,
  help,
  initial,
  perSecond,
  price,
  projects,
  tapValue,
  tick,
  won,
} from './core.js'
import { render } from './shore.js'

const labels = {
  en: {
    title: 'Quiet Cove',
    visitors: 'Sea lions',
    pause: 'Pause',
    resume: 'Resume',
    paused: 'The tide is on hold',
    replay: 'Play again',
    win: 'A quiet shore for all nine!',
    start: 'Open the first path or collect quiet for another project.',
    load: 'Drawing the bay…',
    failure: 'The illustration is unavailable. You can keep playing with the controls.',
    help: 'Help out',
    cost: 'Cost',
    quiet: 'Quiet',
    ebb: 'Ebb tide',
    flood: 'Rising tide',
    second: 's',
    idle: 'Build another resting spot.',
    spots: 'Spots',
    arriving: 'Next arrival in',
    welcome: 'A sea lion has settled in.',
    complete: 'Complete',
    added: 'Another resting spot is ready.',
    session: 'This visit ends when you leave.',
    tools: [
      ['Coastal path', '+1 quiet per second'],
      ['Lookout', 'Arrivals take 2 seconds less'],
      ['Trail signs', '+1 per tap and per second at ebb tide'],
    ],
    docs: ['Legal notice', 'Privacy', 'Cookies', 'Terms'],
  },
  ru: {
    title: 'Тихая бухта',
    visitors: 'Сивучи',
    pause: 'Пауза',
    resume: 'Продолжить',
    paused: 'Прилив подождёт',
    replay: 'Сыграть снова',
    win: 'Вся девятка отдыхает на берегу!',
    start: 'Открой тропу или накопи тишину на другой проект.',
    load: 'Рисуем бухту…',
    failure: 'Не удалось загрузить пейзаж. Можно играть с помощью кнопок.',
    help: 'Помочь',
    cost: 'Цена',
    quiet: 'Тишина',
    ebb: 'Отлив',
    flood: 'Прилив',
    second: 'с',
    idle: 'Обустроим ещё одно место?',
    spots: 'Места',
    arriving: 'Новый гость через',
    welcome: 'На берегу устроился сивуч.',
    complete: 'Готово',
    added: 'Появилось новое место для отдыха.',
    session: 'Игра идёт до закрытия страницы.',
    tools: [
      ['Тропа', '+1 к тишине в секунду'],
      ['Смотровая', 'Гости приплывают на 2 секунды быстрее'],
      ['Указатели', '+1 за нажатие и каждую секунду отлива'],
    ],
    docs: ['Правовая информация', 'Приватность', 'Куки', 'Условия'],
  },
}

const language = new URLSearchParams(location.search).get('lang') === 'ru' ? 'ru' : 'en'
const t = labels[language]
const $ = (id) => document.getElementById(id)
const text = (el, value) => {
  if (el.textContent !== value) el.textContent = value
}
let state = initial()
document.title = t.title
document.documentElement.lang = language
text($('name'), t.title)
text($('visitors'), t.visitors)
text($('session'), t.session)
text($('loading'), t.load)
if (window.top === window) {
  document.querySelector('.language a[lang=' + language + ']').setAttribute('aria-current', 'page')
  for (const [index, path] of ['legal-notice', 'privacy', 'cookies', 'terms'].entries()) {
    const link = document.createElement('a')
    link.href = '/' + language + '/' + path
    link.textContent = t.docs[index]
    $('legal').append(link)
  }
} else {
  document.querySelector('.language').hidden = true
}

const buttons = projects.map((project, i) => {
  const el = document.createElement('button')
  el.type = 'button'
  el.id = project.id
  el.className = 'project'
  const title = document.createElement('strong')
  const detail = document.createElement('span')
  const tag = document.createElement('b')
  detail.textContent = t.tools[i][1]
  el.append(title, detail, tag)
  $('projects').append(el)
  el.addEventListener('click', () => {
    if (!canBuild(state, i)) return
    state = build(state, i)
    text($('report'), t.tools[i][0] + '. ' + t.added)
    update()
  })
  return { el, title, tag }
})

function update() {
  const done = won(state)
  const locked = state.paused || done
  const hasRoom = state.visitors < capacity(state)
  const next = Math.max(1, arrivalTime(state) - state.sinceArrival)
  text(
    $('tide'),
    (ebb(state) ? t.ebb : t.flood) + ' · ' + (20 - (state.elapsed % 20)) + ' ' + t.second,
  )
  text($('supply'), t.quiet + ' ' + state.quiet + ' · +' + perSecond(state) + '/' + t.second)
  text($('count'), state.visitors + ' / ' + goal)
  text($('help'), t.help + ' +' + tapValue(state))
  $('help').disabled = locked
  $('pause').disabled = done
  text($('pause'), state.paused ? t.resume : t.pause)
  $('overlay').hidden = !locked
  $('overlay').classList.toggle('victory', done)
  text($('notice'), done ? t.win : t.paused)
  text($('resume'), done ? t.replay : t.resume)
  const space = t.spots + ' ' + capacity(state) + ' / ' + goal
  const detail = hasRoom
    ? t.arriving + ' ' + next + ' ' + t.second
    : capacity(state)
      ? t.idle
      : t.start
  text($('next'), done ? t.win : space + ' · ' + detail)
  $('bar').style.width =
    (done ? 100 : hasRoom ? Math.min(100, (state.sinceArrival / arrivalTime(state)) * 100) : 0) +
    '%'
  buttons.forEach(({ el, title, tag }, i) => {
    const amount = price(state, i)
    text(title, t.tools[i][0] + ' ' + state.levels[i] + '/' + projects[i].cost.length)
    text(tag, amount === null ? t.complete : t.cost + ' ' + amount)
    el.setAttribute('aria-disabled', String(!canBuild(state, i)))
  })
}

$('help').addEventListener('click', () => {
  state = help(state)
  update()
})
$('pause').addEventListener('click', () => {
  if (won(state)) return
  state = { ...state, paused: !state.paused }
  update()
  if (state.paused) $('resume').focus()
})
$('resume').addEventListener('click', () => {
  state = won(state) ? initial() : { ...state, paused: false }
  text($('report'), '')
  update()
  $('pause').focus()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !won(state)) {
    state = { ...state, paused: true }
    update()
  }
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !e.repeat && !won(state)) $('pause').click()
})
update()
setInterval(() => {
  if (document.hidden || state.paused || won(state)) return
  const before = state.visitors
  state = tick(state)
  if (state.visitors > before) {
    text($('report'), won(state) ? t.win : t.welcome + ' ' + state.visitors + ' / ' + goal)
    if (won(state) && document.hasFocus() && document.activeElement?.tagName === 'BUTTON')
      $('resume').focus({ preventScroll: true })
  }
  update()
}, 1000)

// The state and keyboard controls also work if drawing is unavailable.
function unavailable() {
  $('loading').hidden = false
  text($('loading'), t.failure)
}
const timer = setTimeout(unavailable, 15000)
import('../seal-run-v1/vendor/phaser.esm.js')
  .then(({ default: Phaser }) => {
    const app = render(
      Phaser,
      () => state,
      matchMedia('(prefers-reduced-motion: reduce)'),
      () => {
        clearTimeout(timer)
        $('loading').hidden = true
        $('bay').dataset.ready = 'true'
      },
    )
    window.addEventListener('pagehide', (event) => {
      if (!event.persisted) app.destroy(true)
    })
  })
  .catch(() => {
    clearTimeout(timer)
    unavailable()
  })

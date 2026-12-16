// Static RU/EN copy is also used in the offline shell.
;(function () {
  'use strict'
  var DICT = {
    en: {
      log: 'Weekly titles',
      promoted: 'Title earned · {title}',
      tier0: 'Rookie',
      tier1: 'Scout',
      tier2: 'Chaser',
      tier3: 'Captain',
      tier4: 'All-star',
      tier5: 'Legend',
      levelRules:
        'Your highest confirmed score this week unlocks titles. The hunt starts fresh Monday at 00:00 UTC.',
      unlocked: 'All six titles unlocked',
      nextLevel: '{n} more points for {level}',
      pick: 'Pick a rival',
      rankKeys: 'Use the arrow keys to choose a flag. Enter sets your target.',
      matchText: 'I caught 188 points. Can you match the maximum?',
      tomorrow: 'Tomorrow · {task}',
      today: 'Today · {task}',
      pointsUnit: '{n} pts',
      levelTarget: 'Reach {level} · {n} pts',
      targetRival: '{name} · target {n}',
      selectRival: 'Challenge {name} · {n} pts',
      dropTarget: 'Clear challenge',
      personalTarget: 'Personal target · {n}',
      friendTarget: 'Friend challenge · {n} pts',
      match: 'Match the maximum · 188',
      reached: 'Target reached!',
      splitDiff: '{n} vs best in tab',
      splits: 'Points per 10s',
      interval: '{start}–{end}s · {n} points',
      pace: 'Pace {n}',
      steer: 'Hold and drag to swim, or use the arrow keys',
      touchSteer: 'Touch and drag to swim',
      quickIntro: 'Catch fish for 60s · Drag or use arrow keys',
      quickTouch: 'Catch fish for 60s · Drag to swim',
      howRace:
        'Pick a flag in the rankings to chase that score. Pace compares your score to your best run at the same second. Pace and daily medals last in this tab only.',
      ranked: '#{rank} · {score} pts',
      tie: 'Match won!',
      tabRecord: 'New best in tab!',
      todayTab: 'Daily best in tab · {n}',
      title: 'Seal The Hunter',
      metaDescription:
        'Catch fish in 60 seconds, earn daily medals and climb the weekly leaderboard.',
      hudAriaLabel: 'Hunt controls',
      canvasAriaLabel: 'Hunting grounds. Drag to swim or use WASD or arrow keys. P pauses.',
      hudTimeTitle: 'Time left',
      hudScoreTitle: 'Points',
      hudBestTitle: 'Weekly best',
      btnPause: 'Pause',
      btnResume: 'Resume',
      btnSoundTitle: 'Sound',
      soundOn: 'Mute sound',
      soundOff: 'Enable sound',
      btnAgain: 'Play again',
      btnPlay: 'Play',
      btnShareEnd: 'Share',
      btnShareEndTitle: 'Challenge a friend',
      langSwitchLabel: 'Game language',
      home: 'Main menu',
      paused: 'Paused',
      quit: 'End hunt without scoring',
      ranks: 'Rankings',
      close: 'Close',
      how: 'How to play',
      controls:
        'Hold and drag to swim, or use the arrow keys or WASD. Release to glide. Press P or Esc to pause.',
      rules:
        'Catch prey for 1 point each. A rare lightning star gives 5 points and doubles your speed for 3 seconds.',
      chains:
        'Catch again within 2 seconds to build a streak. Earn up to three medals in one round. The task changes at midnight UTC. Streaks and medals don’t change your score.',
      weekly:
        'Play enters your best score under an anonymous name each week. A game cookie keeps your name until Monday, 00:00 UTC. Offline rounds stay in this tab.',
      artCredit: 'Cover illustration created with AI.',
      intro: '60 seconds. Catch as many fish as you can!',
      guest: 'Rookie seal',
      friend: 'A friend scored {n}. Can you beat it?',
      target: 'Beat {n}',
      beat: 'Challenge won!',
      short: '{n} more to win',
      daily: 'Daily hunt',
      points: 'Score {n} points',
      variety: 'Catch {n} different species',
      chain: 'Get a streak of {n}',
      sprintResult: 'Sprint over · {n} caught',
      sprint: 'Catch {n} in the first 20s',
      shoal: 'Catch {n} round fish',
      medal1: 'Bronze',
      medal2: 'Silver',
      medal3: 'Gold',
      completed: 'Daily gold earned!',
      refresh: 'New in {time}',
      streak: 'Streak {n}',
      result: 'Your catch',
      personal: 'New weekly best!',
      stats: 'Best streak {chain} · Species {kinds}',
      chase: 'Next up · {name} · {score}',
      personalGoal: 'Beat your best · {n}',
      session: 'Best in tab · {n}',
      weeklyBest: 'Weekly best · {n}',
      shareText: 'I scored {score} in 60 seconds. Can you beat me?',
      linkCopied: 'Challenge link copied!',
      copyShare: 'Copy this link',
      lbTitle: 'Weekly leaderboard',
      lbEmpty: 'Be the first to set a score!',
      lbOffline: 'Leaderboard unavailable. You can still play.',
      unsaved: 'Score not confirmed.',
      lbLoading: 'Checking scores…',
      lbMore: 'Show more',
      retry: 'Retry',
      lbPlayers: 'Players · {n}',
      lbYouLine: 'You’re #{rank} of {total} · Top {pct}%',
      me: ' (you)',
      weeklyReset: 'Resets Monday at 00:00 UTC',
      legal: 'Legal notice',
      privacy: 'Privacy',
      cookies: 'Cookies',
      terms: 'Terms',
      noscript: 'JavaScript is required to play.',
    },
    ru: {
      log: 'Звания недели',
      promoted: 'Новое звание · {title}',
      tier0: 'Новичок',
      tier1: 'Разведчик',
      tier2: 'Охотник',
      tier3: 'Капитан',
      tier4: 'Звезда',
      tier5: 'Легенда',
      levelRules:
        'Звание даёт лучший подтверждённый счёт недели. Новая неделя начинается в понедельник в 00:00 UTC.',
      unlocked: 'Все шесть званий открыты',
      nextLevel: 'До звания «{level}» ещё {n}',
      pick: 'Выбери соперника',
      rankKeys: 'Выбери флажок стрелками и нажми Enter, чтобы задать цель.',
      matchText: 'Мой улов — 188 очков. Повторишь максимум?',
      tomorrow: 'Завтра · {task}',
      today: 'Сегодня · {task}',
      pointsUnit: '{n} очк.',
      levelTarget: 'Звание «{level}» · {n} очк.',
      targetRival: '{name} · для победы {n}',
      selectRival: 'Вызвать на поединок · {name} · {n} очк.',
      dropTarget: 'Отменить вызов',
      personalTarget: 'Личная цель · {n}',
      friendTarget: 'Вызов друга · {n} очк.',
      match: 'Повтори максимум · 188',
      reached: 'Цель достигнута!',
      splitDiff: '{n} к рекорду игры',
      splits: 'Очки за каждые 10 с',
      interval: '{start}–{end} с · {n} очк.',
      pace: 'Темп {n}',
      steer: 'Зажми и веди мышью или плыви стрелками',
      touchSteer: 'Коснись воды и веди пальцем',
      quickIntro: 'Лови рыбу 60 секунд · Мышь или стрелки',
      quickTouch: 'Лови рыбу 60 секунд · Веди пальцем',
      howRace:
        'Нажми на флажок в рейтинге и попробуй обогнать соперника. Темп показывает разницу с лучшим раундом на той же секунде. Темп и медали дня сохраняются в этой вкладке.',
      ranked: '№{rank} · {score} очк.',
      tie: 'Максимум повторён!',
      tabRecord: 'Личный рекорд!',
      todayTab: 'Лучший результат задания во вкладке · {n}',
      title: 'Тюль-Охотник',
      metaDescription: 'Лови рыбу за 60 секунд, получай медали дня и поднимайся в рейтинге недели.',
      hudAriaLabel: 'Управление охотой',
      canvasAriaLabel: 'Охота. Веди пальцем или мышью, используй WASD или стрелки. Пауза по P.',
      hudTimeTitle: 'Осталось времени',
      hudScoreTitle: 'Очки',
      hudBestTitle: 'Рекорд недели',
      btnPause: 'Пауза',
      btnResume: 'Продолжить',
      btnSoundTitle: 'Звук',
      soundOn: 'Выключить звук',
      soundOff: 'Включить звук',
      btnAgain: 'Ещё раз',
      btnPlay: 'Играть',
      btnShareEnd: 'Вызов',
      btnShareEndTitle: 'Бросить вызов другу',
      langSwitchLabel: 'Язык игры',
      home: 'Главное меню',
      paused: 'Пауза',
      quit: 'Выйти без результата',
      ranks: 'Рейтинг',
      close: 'Закрыть',
      how: 'Как играть',
      controls:
        'Зажми и веди пальцем или мышью. Можно играть стрелками или WASD. Отпусти, чтобы скользить по инерции. P или Esc — пауза.',
      rules:
        'Каждая добыча даёт 1 очко. Редкая звезда-молния даёт 5 очков и удваивает скорость на 3 секунды.',
      chains:
        'Между уловами до 2 секунд — серия продолжается. За одну охоту можно взять три медали. Задание меняется в полночь по UTC. Серии и медали не меняют счёт.',
      weekly:
        'При игре лучший счёт попадает в рейтинг под псевдонимом. Игровой cookie хранит связь с ним до понедельника, 00:00 UTC. Офлайн-результаты остаются во вкладке.',
      artCredit: 'Обложка создана с помощью ИИ.',
      intro: '60 секунд. Налови побольше рыбы!',
      guest: 'Тюлень-новичок',
      friend: 'Счёт друга — {n}. Сможешь больше?',
      target: 'Побей счёт {n}',
      beat: 'Вызов выигран!',
      short: 'До победы ещё {n}',
      daily: 'Охота дня',
      points: 'Набери {n} очков',
      variety: 'Разных видов добычи — {n}',
      chain: 'Собери серию из {n}',
      sprintResult: 'Спринт окончен · улов {n}',
      sprint: 'Улов за первые 20 с — {n}',
      shoal: 'Поймай круглых рыбок — {n}',
      medal1: 'Бронза',
      medal2: 'Серебро',
      medal3: 'Золото',
      completed: 'Золото дня взято!',
      refresh: 'Смена через {time}',
      streak: 'Серия {n}',
      result: 'Твой улов',
      personal: 'Новый рекорд недели!',
      stats: 'Лучшая серия {chain} · Видов {kinds}',
      chase: 'Впереди · {name} · {score}',
      personalGoal: 'Побей рекорд · {n}',
      session: 'Рекорд игры · {n}',
      weeklyBest: 'Рекорд недели · {n}',
      shareText: 'Мой счёт за 60 секунд — {score}. Сможешь больше?',
      linkCopied: 'Ссылка на вызов скопирована!',
      copyShare: 'Скопируй ссылку',
      lbTitle: 'Доска тюлидеров',
      lbEmpty: 'Открой счёт первым!',
      lbOffline: 'Рейтинг недоступен. Играть можно и без сети.',
      unsaved: 'Результат не подтверждён.',
      lbLoading: 'Проверяем результаты…',
      lbMore: 'Показать ещё',
      retry: 'Повторить',
      lbPlayers: 'Игроков · {n}',
      lbYouLine: 'Твоё место — {rank} из {total} · Топ {pct}%',
      me: ' (ты)',
      weeklyReset: 'Сброс в понедельник в 00:00 UTC',
      legal: 'Реквизиты',
      privacy: 'Приватность',
      cookies: 'Cookie',
      terms: 'Условия',
      noscript: 'Для игры нужен JavaScript.',
    },
  }

  // STANDALONE = игра открыта самостоятельной страницей (прямой URL), не во фрейме.
  // Во фрейме (встраивание на sealife.*) язык приходит из ?lang= и переключателя нет.
  var STANDALONE = (function () {
    try {
      return window.self === window.top
    } catch {
      return false
    }
  })()
  var LANG_KEY = 'seal_hunt_lang'

  function validLang(l) {
    return l === 'ru' || l === 'en' ? l : null
  }
  function storedLang() {
    try {
      return validLang(localStorage.getItem(LANG_KEY))
    } catch {
      return null
    }
  }
  // Язык браузера → поддерживаемая локаль (та же политика, что в src/proxy.ts pickLocale:
  // русскоязычные → ru, остальные → en). Применяем только в standalone.
  function navLang() {
    var n = ((navigator.language || navigator.userLanguage || '') + '').slice(0, 2).toLowerCase()
    return n === 'ru' ? 'ru' : 'en'
  }

  // RU/EN
  //   ?lang= → (standalone) сохранённый выбор → (standalone) язык браузера → en.
  var param = validLang(new URLSearchParams(location.search).get('lang'))
  var LANG = param || (STANDALONE ? storedLang() || navLang() : null) || 'en'
  var STR = DICT[LANG]

  function t(key, vars) {
    return (STR[key] || DICT.en[key] || key).replace(/\{(\w+)\}/g, (_, name) => vars?.[name] ?? '')
  }

  // Применяем статические строки сразу (DOM выше этого скрипта уже распарсен).
  function applyStatic() {
    document.documentElement.lang = LANG
    document.title = t('title')

    var setEach = function (sel, fn) {
      var nodes = document.querySelectorAll(sel)
      for (var i = 0; i < nodes.length; i++) fn(nodes[i])
    }
    setEach('[data-i18n]', function (el) {
      el.textContent = t(el.getAttribute('data-i18n'))
    })
    setEach('[data-i18n-title]', function (el) {
      el.title = t(el.getAttribute('data-i18n-title'))
    })
    setEach('[data-i18n-aria]', function (el) {
      el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria')))
    })
    setEach('[data-i18n-content]', function (el) {
      el.setAttribute('content', t(el.getAttribute('data-i18n-content')))
    })
  }

  applyStatic()

  // Сменить язык во время игры (standalone-переключатель). persist=true → запомнить ВЫБОР
  // (COMPLIANCE: язык в localStorage только после явного выбора пользователя). После смены
  // зовём onChange — game.js перерисовывает динамику (приветствие, интро, доску, заметки).
  var onChange = null
  function setLang(l, persist) {
    l = validLang(l) || 'ru'
    LANG = l
    STR = DICT[LANG]
    applyStatic()
    window.SealI18n.lang = LANG
    if (persist) {
      try {
        localStorage.setItem(LANG_KEY, LANG)
      } catch {}
    }
    if (typeof onChange === 'function') {
      try {
        onChange(LANG)
      } catch {}
    }
  }

  window.SealI18n = {
    lang: LANG,
    t: t,
    dict: DICT,
    standalone: STANDALONE,
    setLang: setLang,
    onLangChange: function (cb) {
      onChange = cb
    },
  }
})()

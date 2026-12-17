import type { Locale } from '../i18n/config'

export const phraseLimit = 160

const words: Record<Locale, Record<string, string>> = {
  en: {
    hello: 'ahoy',
    hi: 'arf',
    friend: 'flipper pal',
    friends: 'flipper pals',
    everyone: 'the whole cove',
    thanks: 'a fishful of thanks',
    coffee: 'kelp brew',
    lunch: 'herring break',
    meeting: 'raft summit',
    work: 'fish duty',
    weekend: 'the long loaf',
    hurry: 'flippers up',
    walk: 'waddle',
    sleep: 'snooze on a rock',
    home: 'the haul-out',
    bye: 'sea you later',
  },
  ru: {
    привет: 'тюленьк',
    здравствуйте: 'машу ластой',
    друг: 'усатый',
    друзья: 'ластоногие',
    спасибо: 'рыбное спасибо',
    кофе: 'рыбный латте',
    обед: 'рыбный час',
    обедать: 'за рыбкой',
    встреча: 'слёт на льдине',
    работа: 'рыбная вахта',
    выходные: 'дни лежания',
    пойдём: 'поплывём',
    пойдем: 'поплывём',
    иду: 'плыву',
    спать: 'дремать на камушке',
    домой: 'на лежбище',
    пока: 'до всплытия',
  },
}

// Keep the original punctuation. Cyrillic words need Unicode boundaries, not JS \b.
export function sealSpeak(locale: Locale, phrase: string): string {
  if (phrase.length > phraseLimit) return ''
  const source = phrase.trim().normalize('NFC')
  if (!source) return ''
  const dictionary = words[locale]
  const translated = source.replace(/[\p{L}\p{M}\p{N}_]+/gu, (word) => {
    const key = word.toLowerCase()
    if (!Object.hasOwn(dictionary, key)) return word
    const replacement = dictionary[key]
    if (word === word.toUpperCase()) return replacement.toUpperCase()
    if (word[0] !== key[0]) return replacement[0].toUpperCase() + replacement.slice(1)
    return replacement
  })
  if (translated !== source) return translated
  return locale === 'ru'
    ? `Передаю усами — «${source}» Приём!`
    : `Flipper radio — “${source}” Over!`
}

export const stations = {
  seal: {
    en: {
      title: 'Which seal are you today?',
      prompt: 'Pick a place to land',
      choices: ['A sunny rock', 'A floating ice rink', 'The fish market', 'A foggy pier'],
      identities: [
        'Solar-powered seal',
        'Figure-skating seal',
        'Herring inspector',
        'Fog detective',
      ],
      lines: [
        'My calendar is full of low tides and long naps.',
        'My left flipper has a plan. The right one wants a snack.',
        'I waved at a boat. I think I’m the captain now.',
        'I’ve set my out-of-office reply to “Arf”.',
        'I’m taking the scenic route to the next rock.',
      ],
    },
    ru: {
      title: 'Какой ты тюлень сегодня?',
      prompt: 'Где приземлимся?',
      choices: ['Тёплый камень', 'Плавучий каток', 'Рыбный рынок', 'Пирс в тумане'],
      identities: [
        'Тюлень на солнечной батарее',
        'Тюлень-фигурист',
        'Инспектор селёдки',
        'Сыщик в тумане',
      ],
      lines: [
        'Весь день расписан. То отлив, то тихий час.',
        'У левой ласты есть план. Правая хочет перекусить.',
        'Машу ластой кораблю. Кажется, теперь я капитан.',
        'Автоответчик на сегодня — «Тюленьк».',
        'Плыву к соседнему камню по живописному маршруту.',
      ],
    },
  },
  stars: {
    en: {
      title: 'Seal horoscope',
      prompt: 'Pick a made-up constellation',
      choices: ['The Whiskers', 'The Buoy', 'The Sprat', 'The Lighthouse', 'The Great Flipper'],
      lines: [
        'A wave will come your way. Wave back.',
        'A rock with a sea view is about to become available.',
        'The moon is in your snack drawer. Check for crumbs.',
        'Your lucky number is two. Keep a second biscuit handy.',
        'A seagull will ask for directions. Point at the sky.',
        'The tide will bring an invitation to do absolutely nothing.',
      ],
    },
    ru: {
      title: 'Тюлений гороскоп',
      prompt: 'Выбери выдуманное созвездие',
      choices: ['Усы', 'Буй', 'Килька', 'Маяк', 'Большая Ласта'],
      lines: [
        'Волна помашет тебе. Помаши в ответ.',
        'Скоро освободится камень с видом на море.',
        'Луна в ящике с печеньем. Проверь, остались ли крошки.',
        'Число удачи — два. Возьми второе печенье.',
        'Чайка спросит дорогу. Покажи ластой на небо.',
        'Прилив принесёт приглашение ничего не делать.',
      ],
    },
  },
}

export type Station = keyof typeof stations

// The same UTC day and choice produce matching EN and RU readings without a user ID.
export function dailyReading(station: Station, locale: Locale, day: number, choice: number) {
  const data = stations[station][locale]
  const label = data.choices[choice]
  if (!label || !Number.isSafeInteger(day)) return ''
  const title = 'identities' in data ? data.identities[choice] : label
  const index = (((day + choice) % data.lines.length) + data.lines.length) % data.lines.length
  return `${title} · ${data.lines[index]}`
}

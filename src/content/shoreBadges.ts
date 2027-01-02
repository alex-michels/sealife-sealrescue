import type { Locale } from '../i18n/config'

export const spots = ['seal', 'sail', 'light'] as const
export type Spot = (typeof spots)[number]

export const shore = {
  en: {
    seal: {
      action: 'Wave to the seal',
      title: 'Whisker scout',
      story: 'The seal waves back with both flippers. There goes the fish sandwich.',
      clue: 'A pair of whiskers is peeking out beside the big SeaLife.Info sign.',
    },
    sail: {
      action: 'Hoist the sail',
      title: 'Tide pilot',
      story: 'The crew has raised a sail. It used to be the captain’s picnic blanket.',
      clue: 'A little boat is sailing just above “All sections”.',
    },
    light: {
      action: 'Light the beacon',
      title: 'Light keeper',
      story: 'The lighthouse blinks, and three sleepy seals blink back.',
      clue: 'Look for a tiny lighthouse just above “Latest”.',
    },
    count: 'Badges found',
    complete: 'Full crew aboard! All three badges are yours.',
    save: 'Save badge',
    boards:
      'Ready for a leaderboard? Quizzes have weekly rankings. Games have their own scoreboards. Save your badges before you leave.',
    quizzes: 'Quizzes',
    games: 'Games',
    note: 'Reloading clears your collection. Save each badge to keep it.',
  },
  ru: {
    seal: {
      action: 'Помахать тюленю',
      title: 'Усатый разведчик',
      story: 'Тюлень машет обеими ластами в ответ. Эх, уплыл бутерброд с рыбой.',
      clue: 'В самом верху, у надписи «Тюлень.Инфо», торчат чьи-то усы.',
    },
    sail: {
      action: 'Поднять парус',
      title: 'Лоцман приливов',
      story: 'Команда подняла парус. Капитан узнал в нём свою скатерть.',
      clue: 'Чуть выше надписи «Все разделы» плывёт маленький кораблик.',
    },
    light: {
      action: 'Зажечь маяк',
      title: 'Смотритель маяка',
      story: 'Маяк подмигнул. Три сонных тюленя подмигнули в ответ.',
      clue: 'Поищи крошечный маяк над словом «Свежее».',
    },
    count: 'Значков найдено',
    complete: 'Вся команда в сборе! У тебя три значка.',
    save: 'Скачать значок',
    boards:
      'Хочется посоревноваться? В квизах есть рейтинг недели, а в играх — свои таблицы рекордов. Скачайте значки перед уходом.',
    quizzes: 'Квизы',
    games: 'Игры',
    note: 'При перезагрузке коллекция сбросится. Можно скачать каждый значок на память.',
  },
} satisfies Record<
  Locale,
  Record<Spot, { action: string; title: string; story: string; clue: string }> & {
    count: string
    complete: string
    save: string
    note: string
    boards: string
    quizzes: string
    games: string
  }
>

export type Album = { found: readonly Spot[]; open: readonly Spot[] }
export const emptyAlbum: Album = { found: [], open: [] }

// Opening another panel leaves earlier ones in place so the current target stays put.
export function toggleSpot(album: Album, spot: Spot): Album {
  const { found, open } = album
  return {
    found: found.includes(spot) ? found : [...found, spot],
    open: open.includes(spot) ? open.filter((item) => item !== spot) : [...open, spot],
  }
}

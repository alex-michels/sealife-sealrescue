import { createHash } from 'node:crypto'
import type { Locale } from '../i18n/config'

export type Pair = Record<Locale, string>
export const both = (en: string, ru: string): Pair => ({ en, ru })

export const evidence = {
  harbour: 'https://faculty.washington.edu/chudler/seals.html',
  seaLion: 'https://oceanservice.noaa.gov/facts/seal-sealion.html',
  ringed: 'https://www.fisheries.noaa.gov/species/ringed-seal',
  bearded: 'https://www.fisheries.noaa.gov/species/bearded-seal',
  crabeater: 'https://www.antarctica.gov.au/about-antarctica/animals/seals/crabeater-seal/',
  krill: 'https://www.antarctica.gov.au/about-antarctica/animals/krill/',
  leopard: 'https://www.antarctica.gov.au/about-antarctica/animals/seals/leopard-seal/',
  weddell: 'https://www.antarctica.gov.au/about-antarctica/animals/seals/weddell-seal/',
} as const
export const verified = { checkedAt: '2027-01-01', confidence: 0.95 }
type Card = {
  question: Pair
  options: [Pair, Pair]
  answer: 0 | 1
  detail: Pair
  source: keyof typeof evidence
}
export const quiz: Card[] = [
  {
    question: both(
      'A tiny submarine crosses a pool. Which tool helped two harbour seals follow its wake?',
      'По бассейну проплыла мини-подлодка. Чем два обыкновенных тюленя уловили её след?',
    ),
    options: [both('Whiskers', 'Усами'), both('Claws', 'Когтями')],
    answer: 0,
    detail: both(
      'In this experiment, the seals followed the trail of moving water with their whiskers even when blindfolded.',
      'В опыте тюлени даже с повязкой на глазах находили след подлодки по движению воды. Помогли вибриссы, то есть усы.',
    ),
    source: 'harbour',
  },
  {
    question: both(
      'Two silhouettes on the shore. One has little flaps sticking out behind its eyes. Which animal is it?',
      'На снимке два силуэта. У одного за глазами торчат маленькие ушные раковины. Кто это?',
    ),
    options: [both('A true seal', 'Настоящий тюлень'), both('A sea lion', 'Морской лев')],
    answer: 1,
    detail: both(
      'Sea lions have visible ear flaps. True seals have small ear openings.',
      'У морского льва есть наружные ушные раковины. У настоящих тюленей видны только слуховые отверстия.',
    ),
    source: 'seaLion',
  },
  {
    question: both(
      'An Arctic ringed seal pup has a roof over its head. What is it usually made of?',
      'У детёныша кольчатой нерпы в Арктике над головой крыша. Из чего она обычно сделана?',
    ),
    options: [both('Snow', 'Из снега'), both('Seaweed', 'Из водорослей')],
    answer: 0,
    detail: both(
      'Ringed seals usually give birth and nurse their pups in snow shelters on the ice.',
      'Самки кольчатой нерпы обычно рожают и кормят детёнышей в снежных укрытиях на льду.',
    ),
    source: 'ringed',
  },
]
export const quest: Card[] = [
  {
    question: both(
      'The logbook of the research vessel Foxtail got wet. Recover four details in the right order. The first page mentions a bearded seal sweeping its whiskers over the seabed. What might it be looking for?',
      'Судовой журнал «Лисьего хвоста» промок. Восстановите четыре записи по порядку. На первой странице морской заяц водит усами по дну. Что он ищет?',
    ),
    options: [both('An ice roof', 'Ледяную крышу'), both('Food', 'Пищу')],
    answer: 1,
    detail: both(
      'The bearded seal uses its long, sensitive whiskers to find food on the seafloor. First entry restored.',
      'Длинные чувствительные вибриссы помогают морскому зайцу находить пищу на дне. Первая запись восстановлена.',
    ),
    source: 'bearded',
  },
  {
    question: both(
      'The next page is from Antarctica. A crabeater seal appears beside a sketch of a swarm. Which label belongs on the sketch?',
      'Вторая запись из Антарктики. Рядом с тюленем-крабоедом нарисовано скопление мелких животных. Какая подпись подходит к его обеду?',
    ),
    options: [
      both('Antarctic krill', 'Антарктический криль'),
      both('Shore crabs', 'Береговые крабы'),
    ],
    answer: 0,
    detail: both(
      'The name is a tricky clue. Crabeater seals feed on Antarctic krill. Keep that sketch for the next page.',
      'Название легко сбивает со следа. Тюлени-крабоеды питаются антарктическим крилем. Сохраняйте рисунок для следующей страницы.',
    ),
    source: 'crabeater',
  },
  {
    question: both(
      'A second jaw drawing is labelled “leopard seal”. Which detail links it to the krill sketch?',
      'На следующем рисунке челюсть морского леопарда. Какая деталь связывает её с рисунком криля?',
    ),
    options: [
      both('A long tongue that traps light', 'Язык, улавливающий свет'),
      both('Teeth that strain krill', 'Зубы для отцеживания криля'),
    ],
    answer: 1,
    detail: both(
      'Leopard seals can strain krill from water with their teeth. Their varied diet also includes fish and penguins.',
      'Морской леопард умеет отцеживать криль зубами. В его рацион также входят рыба и пингвины.',
    ),
    source: 'leopard',
  },
  {
    question: both(
      'One last winter entry. A Weddell seal scrapes new ice at the edge of a hole. Why keep doing it?',
      'Последняя зимняя запись. Тюлень Уэдделла соскребает зубами свежий лёд по краям лунки. Зачем он возвращается к этой работе?',
    ),
    options: [
      both('To keep a breathing hole open', 'Чтобы сохранить доступ к воздуху'),
      both('To bury a supply of krill', 'Чтобы спрятать запас криля'),
    ],
    answer: 0,
    detail: both(
      'Weddell seals use their incisors and canines to keep breathing holes open. The winter entry is legible again.',
      'Тюлени Уэдделла очищают дыхательные лунки резцами и клыками. Зимняя запись снова читается.',
    ),
    source: 'weddell',
  },
]
export const questName = both('The soaked logbook', 'Промокший журнал')
export const questDescription = both(
  'A four-stage polar mystery for one player, in English and Russian. Play in this private Telegram chat.',
  'Полярное расследование из четырёх этапов для одного игрока на русском и английском языках. Проходите в этом личном чате Telegram.',
)
export const contentRevision = createHash('sha256')
  .update(JSON.stringify([evidence, verified, quiz, quest, questName, questDescription]))
  .digest('hex')

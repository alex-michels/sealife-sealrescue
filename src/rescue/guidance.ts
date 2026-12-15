import type { Locale } from '../i18n/config'
import { t } from '../i18n/ui'
import {
  doKeys,
  neverKeys,
  scenarioFields,
  scenarioKeys,
  signKeys,
  type ScenarioKey,
} from './guidanceFields'

const uiKeys = [
  'rescueHeadline',
  'rescueNormal',
  'rescueDoTitle',
  ...doKeys,
  'rescueDistance',
  'rescueNeverTitle',
  ...neverKeys,
  'rescueBite',
  'rescueSignsTitle',
  ...signKeys,
  'rescueCta',
  'questResult',
  'questRestart',
] as const

type ScenarioField = `${ScenarioKey}${keyof typeof scenarioFields}`
type QuestField = ScenarioField | 'questNext' | 'questShowResult' | 'questSummary' | 'questCta'
type GuidanceKey = (typeof uiKeys)[number] | QuestField
type Guidance = Record<GuidanceKey, string>
type Overrides = Partial<Record<GuidanceKey, string | null>>

// Исходные формулировки и их перевод. Проверка и источники — docs/rescue-guidance.md.
const questCopy: Record<Locale, Record<QuestField, string>> = {
  en: {
    beachQuestion: 'A seal is alone on the beach. What do you do?',
    beachWrongAnswer: 'Walk up and pet it',
    beachWrongFeedback: 'No. Do not touch the seal. It may bite.',
    beachRightAnswer: 'Keep distance, move dogs away',
    beachRightFeedback: 'Right. Give the seal space and keep dogs on a lead.',

    pupQuestion: 'It is a pup, and it is alone. No mother in sight for an hour.',
    pupWrongAnswer: 'Pick it up — it is abandoned',
    pupWrongFeedback:
      'No. A lone pup is not necessarily abandoned. A grey seal mother may spend hours at sea. People nearby can keep her from coming back.',
    pupRightAnswer: 'Leave it and watch from a distance',
    pupRightFeedback:
      'Right. Stay well back so the mother can return. If you are concerned, call a rescue centre for advice.',

    restQuestion: 'The seal lies still and seems to be sleeping.',
    restWrongAnswer: 'Push it into the water — it belongs there',
    restWrongFeedback:
      'Never push a seal into the water. A pup forced into the sea can become exhausted or drown.',
    restRightAnswer: 'Leave it be: sleeping ashore is normal',
    restRightFeedback: 'Right. Seals come ashore to rest. Do not disturb the animal.',

    injuryQuestion: 'The seal has a visible wound and is struggling to breathe.',
    injuryWrongAnswer: 'Watch from afar and wait',
    injuryWrongFeedback:
      'Watching is not enough here. A wound and laboured breathing are signs of distress. Call a rescue centre and stay back.',
    injuryRightAnswer: 'Call a centre without approaching',
    injuryRightFeedback:
      'Right. Describe what you see from a distance and follow the advice of the rescue team.',

    waitingQuestion: 'The rescue team is on the way. What do you do until they arrive?',
    waitingWrongAnswer: 'Pour water on it and cover it',
    waitingWrongFeedback:
      'No. Do not pour water on the seal, cover it or feed it. Follow the rescue team’s advice.',
    waitingRightAnswer: 'Keep your distance and move people and dogs away',
    waitingRightFeedback:
      'Right. Keep the area quiet and give the seal space until the team arrives.',

    questNext: 'Next →',
    questShowResult: 'See result →',
    questSummary:
      'Keep your distance and leave the seal undisturbed. If you see signs of distress, call a rescue centre. Find one in the directory.',
    questCta: 'Try the quest →',
  },
  ru: {
    beachQuestion: 'Тюлень один на берегу. Что делаешь?',
    beachWrongAnswer: 'Подойти и погладить',
    beachWrongFeedback: 'Нет. Не трогайте тюленя. Он может укусить.',
    beachRightAnswer: 'Держать дистанцию, убрать собак',
    beachRightFeedback: 'Верно. Дайте тюленю пространство и держите собак на поводке.',

    pupQuestion: 'Это детёныш, и он один. Матери рядом нет уже час.',
    pupWrongAnswer: 'Забрать — он брошен',
    pupWrongFeedback:
      'Нет. Одинокий детёныш не обязательно брошен. Самка серого тюленя может уйти в море на несколько часов. Люди рядом могут помешать ей вернуться.',
    pupRightAnswer: 'Оставить и наблюдать издалека',
    pupRightFeedback:
      'Верно. Отойдите подальше, чтобы мать могла вернуться. Если беспокоитесь, позвоните в центр за советом.',

    restQuestion: 'Тюлень лежит неподвижно и, кажется, спит.',
    restWrongAnswer: 'Столкнуть в воду — там ему лучше',
    restWrongFeedback:
      'Никогда не сталкивайте тюленя в воду. Если заставить детёныша плыть, он может выбиться из сил или утонуть.',
    restRightAnswer: 'Не мешать: сон на берегу — норма',
    restRightFeedback: 'Верно. Тюлени выходят на берег отдыхать. Не тревожьте животное.',

    injuryQuestion: 'У тюленя видна рана, он тяжело дышит.',
    injuryWrongAnswer: 'Наблюдать издалека и подождать',
    injuryWrongFeedback:
      'Здесь наблюдения мало. Рана и тяжёлое дыхание — признаки беды. Позвоните в центр, не приближаясь к тюленю.',
    injuryRightAnswer: 'Позвонить в центр, не подходя',
    injuryRightFeedback: 'Верно. Опишите, что видите издалека, и следуйте советам специалистов.',

    waitingQuestion: 'Специалисты едут. Что делать до их приезда?',
    waitingWrongAnswer: 'Полить водой и накрыть',
    waitingWrongFeedback:
      'Нет. Не поливайте тюленя водой, не накрывайте и не кормите его. Следуйте советам специалистов.',
    waitingRightAnswer: 'Держать дистанцию и увести людей и собак',
    waitingRightFeedback:
      'Верно. Соблюдайте тишину и оставьте вокруг тюленя свободное пространство до приезда специалистов.',

    questNext: 'Дальше →',
    questShowResult: 'Итог →',
    questSummary:
      'Держите дистанцию и не тревожьте тюленя. Если заметили признаки беды, позвоните в центр. Найдите его в каталоге.',
    questCta: 'Пройти квест →',
  },
}

export function defaultGuidance(locale: Locale): Guidance {
  const ui = Object.fromEntries(uiKeys.map((key) => [key, t(locale, key)])) as Record<
    (typeof uiKeys)[number],
    string
  >
  return { ...ui, ...questCopy[locale] }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

// Редактор начинает с проверенного текста, но видит собственный незаконченный
// сценарий. Нельзя дополнять его ответами из другой версии при следующем сохранении.
export function guidanceForEditor(locale: Locale, doc: Overrides) {
  const copy = { ...doc }
  const defaults = defaultGuidance(locale)
  for (const key of [
    ...uiKeys,
    'questNext',
    'questShowResult',
    'questSummary',
    'questCta',
  ] as const) {
    if (!text(copy[key])) copy[key] = defaults[key]
  }
  for (const key of scenarioKeys) {
    const keys = Object.keys(scenarioFields).map((suffix) => `${key}${suffix}` as ScenarioField)
    if (keys.every((name) => !text(copy[name]))) {
      for (const name of keys) copy[name] = defaults[name]
    }
  }
  return copy
}

function scenario(key: ScenarioKey, copy: Overrides) {
  return {
    question: text(copy[`${key}Question`]),
    options: [
      {
        ok: false,
        label: text(copy[`${key}WrongAnswer`]),
        feedback: text(copy[`${key}WrongFeedback`]),
      },
      {
        ok: true,
        label: text(copy[`${key}RightAnswer`]),
        feedback: text(copy[`${key}RightFeedback`]),
      },
    ],
  }
}

// В кнопке HTML схлопывает переносы и повторные пробелы.
function comparableLabel(label: string) {
  return label.normalize().toLowerCase().replace(/\s+/gu, ' ')
}

/** Неполный перевод не должен соединять новый вопрос со старыми ответами. */
export function resolveGuidance(locale: Locale, copy: Overrides = {}) {
  const defaults = defaultGuidance(locale)
  const field = (key: GuidanceKey) => text(copy[key]) || defaults[key]
  const steps = scenarioKeys.map((key) => {
    const step = scenario(key, copy)
    if (
      !step.question ||
      step.options.some(({ label, feedback }) => !label || !feedback) ||
      comparableLabel(step.options[0].label) === comparableLabel(step.options[1].label)
    ) {
      return scenario(key, defaults)
    }
    return step
  })
  return {
    field,
    quest: {
      steps,
      next: field('questNext'),
      showResult: field('questShowResult'),
      result: field('questResult'),
      summary: field('questSummary'),
      restart: field('questRestart'),
      directory: field('rescueCta'),
    },
  }
}

export type QuestCopy = ReturnType<typeof resolveGuidance>['quest']

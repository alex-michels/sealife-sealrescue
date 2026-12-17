// Фиксированный порядок блоков и ответов. В CMS меняются только локализованные строки.
export const doKeys = ['rescueStep1', 'rescueStep2', 'rescueStep3', 'rescueStep4'] as const
export const neverKeys = ['rescueNever1', 'rescueNever2', 'rescueNever3', 'rescueNever4'] as const
export const signKeys = [
  'rescueSign1',
  'rescueSign2',
  'rescueSign3',
  'rescueSign4',
  'rescueSign5',
  'rescueSign6',
  'rescueSign7',
] as const

export const scenarioKeys = ['beach', 'pup', 'rest', 'injury', 'waiting'] as const
export type ScenarioKey = (typeof scenarioKeys)[number]

export const scenarioFields = {
  Question: 'Ситуация или вопрос',
  WrongAnswer: 'Неверный ответ',
  WrongFeedback: 'Объяснение ошибки',
  RightAnswer: 'Верный ответ',
  RightFeedback: 'Почему это верно',
} as const

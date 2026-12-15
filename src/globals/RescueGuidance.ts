import type { Field, GlobalConfig } from 'payload'
import { isEditor } from '../access/roles'
import { isLocale } from '../i18n/config'
import { guidanceForEditor } from '../rescue/guidance'
import {
  doKeys,
  neverKeys,
  scenarioFields,
  scenarioKeys,
  signKeys,
  type ScenarioKey,
} from '../rescue/guidanceFields'

const copy = (name: string, label: string): Field => ({
  name,
  label,
  type: 'textarea',
  localized: true,
  maxLength: 1000,
  admin: { rows: 2 },
})

const scenarios: Record<ScenarioKey, string> = {
  beach: 'Тюлень на берегу',
  pup: 'Одинокий детёныш',
  rest: 'Отдых',
  injury: 'Признаки травмы',
  waiting: 'Ожидание специалистов',
}

// Вкладки и сворачиваемые блоки не добавляют вложенности в API и БД.
export const RescueGuidance: GlobalConfig = {
  slug: 'rescue-guidance',
  label: 'Спасение тюленей — инструкции и квест',
  access: { read: () => true, update: isEditor },
  hooks: {
    afterRead: [
      async ({ doc, req }) => {
        // Только для редактора и только в выбранной локали. Чтение не изменяет БД.
        if (!req.locale || !isLocale(req.locale) || !(await isEditor({ req }))) return doc
        return guidanceForEditor(req.locale, doc)
      },
    ],
  },
  admin: {
    description:
      'Сохранённые изменения видны сразу. Сверьте рекомендации с первоисточниками. ' +
      'Сначала заполните EN, затем RU. Заголовки и вводные абзацы страниц находятся в «Контенте разделов».',
  },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Инструкция и главная',
          description:
            'Пустое поле заменяется встроенным текстом на выбранном языке. Шаги и дистанция также видны на главной. Кнопка каталога используется и на главной, и в квесте.',
          fields: [
            copy('rescueHeadline', 'Заголовок на главной'),
            copy('rescueNormal', 'Когда вмешательство не требуется'),
            copy('rescueDoTitle', 'Заголовок списка действий'),
            ...doKeys.map((key, index) => copy(key, `Шаг ${index + 1}`)),
            copy('rescueDistance', 'Примечание о дистанции'),
            copy('rescueNeverTitle', 'Заголовок списка запретов'),
            ...neverKeys.map((key, index) => copy(key, `Запрет ${index + 1}`)),
            copy('rescueBite', 'Предупреждение об укусах'),
            copy('rescueSignsTitle', 'Заголовок списка признаков'),
            ...signKeys.map((key, index) => copy(key, `Повод позвонить ${index + 1}`)),
            copy('rescueCta', 'Кнопка каталога центров'),
            copy('questCta', 'Кнопка перехода к квесту'),
          ],
        },
        {
          label: 'Квест',
          description:
            'Заполните все пять полей каждого изменённого сценария. Если хотя бы одно поле пусто или варианты совпадают, посетитель увидит встроенный сценарий целиком. Сохраняйте смысл верного и неверного ответа.',
          fields: [
            ...scenarioKeys.map((key, index): Field => ({
              type: 'collapsible',
              label: `${index + 1}. ${scenarios[key]}`,
              admin: { initCollapsed: true },
              fields: Object.entries(scenarioFields).map(([field, label]) =>
                copy(`${key}${field}`, label),
              ),
            })),
            copy('questNext', 'Кнопка перехода к следующему вопросу'),
            copy('questShowResult', 'Кнопка перехода к итогу'),
            copy('questResult', 'Заголовок итога'),
            copy('questSummary', 'Текст итога'),
            copy('questRestart', 'Кнопка перезапуска'),
          ],
        },
      ],
    },
  ],
}

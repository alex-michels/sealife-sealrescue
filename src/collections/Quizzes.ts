import { ValidationError, type CollectionBeforeChangeHook, type CollectionConfig } from 'payload'
import type { Quiz } from '../payload-types'
import {
  answerableQuestions,
  quizReference,
  silhouetteCues,
  type SilhouetteCue,
} from '../content/quiz'
import { readPublishedOrStaff, canCreateContent, canUpdateContent, isEditor } from '../access/roles'
import { forceAgentDrafts } from '../hooks/contentHooks'
import { provenanceField } from '../fields/provenance'

const cueLabels: Record<SilhouetteCue, string> = {
  elephant: 'Северный морской слон',
  bearded: 'Морской заяц',
  hooded: 'Хохлач',
  ribbon: 'Полосатый тюлень',
}

// Editors may save a work in progress. Only complete cards can go live.
const validatePublishedCards: CollectionBeforeChangeHook<Quiz> = ({ data, originalDoc }) => {
  if ((data._status ?? originalDoc?._status) !== 'published') return data
  const questions = data.questions === undefined ? originalDoc?.questions : data.questions
  questions?.forEach((question, index) => {
    if (!question.card || question.card === 'standard') return
    if (!answerableQuestions([question]).length) {
      throw new ValidationError({
        errors: [
          {
            path: 'questions.' + index + '.card',
            message:
              'Заполните вопрос, варианты без повторов, один верный ответ, объяснение и HTTPS-ссылку на источник.',
          },
        ],
      })
    }
  })
  return data
}

export const Quizzes: CollectionConfig = {
  slug: 'quizzes',
  admin: { useAsTitle: 'title', defaultColumns: ['title', '_status', 'updatedAt'] },
  versions: { drafts: true },
  access: {
    read: readPublishedOrStaff,
    create: canCreateContent,
    update: canUpdateContent,
    delete: isEditor,
  },
  hooks: { beforeChange: [forceAgentDrafts, validatePublishedCards] },
  fields: [
    { name: 'title', type: 'text', required: true, localized: true },
    { name: 'slug', type: 'text', required: true, unique: true },
    { name: 'description', type: 'textarea', localized: true },
    {
      name: 'questions',
      type: 'array',
      minRows: 1,
      labels: { singular: 'Вопрос', plural: 'Вопросы' },
      fields: [
        { name: 'question', type: 'text', required: true, localized: true },
        {
          name: 'card',
          type: 'select',
          label: 'Вид карточки',
          options: [
            { label: 'Обычный вопрос', value: 'standard' },
            { label: 'Миф или правда?', value: 'myth' },
            ...silhouetteCues.map((value) => ({ label: 'Силуэт · ' + cueLabels[value], value })),
          ],
          admin: {
            description:
              'У мифа два варианта, у силуэта от двух до шести. Добавьте текстовую подсказку к силуэту, один верный ответ, объяснение и ссылку на источник.',
          },
        },
        {
          name: 'sourceUrl',
          type: 'text',
          label: 'Источник объяснения (HTTPS)',
          validate: (value: string | null | undefined) =>
            !value ||
            Boolean(quizReference(value)) ||
            'Укажите HTTPS-адрес источника без данных для входа.',
        },
        {
          name: 'options',
          type: 'array',
          minRows: 2,
          labels: { singular: 'Вариант', plural: 'Варианты' },
          fields: [
            { name: 'text', type: 'text', required: true, localized: true },
            { name: 'isCorrect', type: 'checkbox', defaultValue: false },
          ],
        },
        { name: 'explanation', type: 'textarea', localized: true },
      ],
    },
    {
      name: 'aiGenerated',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        description:
          'Устаревший одиночный флаг: не различает язык. Заполняйте группу «provenance» ' +
          '(M1-T08/EU-11).',
      },
    },
    provenanceField(),
  ],
}

import type { CollectionConfig } from 'payload'
import { guardSubmission, recordSubmission, recordSubmissionDeletion } from '../hooks/moderation'
import { moderateSubmission } from '../endpoints/moderation'
import { isEditor, isEditorField } from '../access/roles'
import { canCreateSubmission, submitReport } from '../endpoints/report'
import { incrementReaction } from '../endpoints/reactions'

/**
 * UGC: премодерация всегда. Минимум персональных данных (GDPR / data minimization).
 * Email НЕ запрашиваем — только опциональный ник в TG/VK, если человек хочет ответ.
 */
export const UserSubmissions: CollectionConfig = {
  slug: 'user-submissions',
  admin: {
    useAsTitle: 'summary',
    defaultColumns: ['summary', 'submissionType', 'status', 'createdAt'],
    description: 'Присланное пользователями: мем-подписи, правки, новые центры, жалобы.',
  },
  access: {
    read: isEditor,
    create: canCreateSubmission, // Прямой CRUD только для editor/admin. Публичный путь — /submit.
    update: isEditor,
    delete: isEditor,
  },
  endpoints: [submitReport, moderateSubmission],
  forceSelect: { status: true },
  hooks: {
    beforeChange: [guardSubmission],
    afterChange: [recordSubmission],
    beforeDelete: [recordSubmissionDeletion],
  },
  fields: [
    { name: 'summary', type: 'text' },
    {
      name: 'submissionType',
      type: 'select',
      required: true,
      options: [
        { label: 'Подпись к мему', value: 'meme_caption' },
        { label: 'Правка', value: 'correction' },
        { label: 'Новый центр', value: 'new_center' },
        { label: 'Жалоба', value: 'report' },
        { label: 'Другое', value: 'other' },
      ],
    },
    { name: 'content', type: 'textarea', required: true },
    { name: 'relatedCollection', type: 'text' },
    { name: 'relatedId', type: 'text' },
    {
      name: 'contactHandle',
      type: 'text',
      admin: { description: 'НЕОБЯЗАТЕЛЬНО. Ник в TG/VK для ответа. Email не запрашиваем (минимизация данных).' },
    },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'pending',
      // Премодерация (EU-10/DSA): статус меняет ТОЛЬКО editor/admin. Без field-access
      // аноним мог прислать status:'approved' в публичный create и самоодобриться
      // (найдено тестом QA-25) — теперь значение отбрасывается, остаётся default pending.
      access: { create: isEditorField, update: isEditorField },
      options: ['pending', 'approved', 'rejected'],
    },
  ],
}

/**
 * M1-T12. Публичный POST /increment добавляет единицу к счётчику в PostgreSQL.
 * Прямое изменение счётчиков доступно только редактору и администратору.
 */
export const Reactions: CollectionConfig = {
  slug: 'reactions',
  endpoints: [incrementReaction],
  indexes: [{ fields: ['key', 'emoji'], unique: true }],
  admin: { useAsTitle: 'key', defaultColumns: ['key', 'emoji', 'count'] },
  access: {
    read: () => true,
    create: isEditor,
    update: isEditor,
    delete: isEditor,
  },
  fields: [
    { name: 'key', type: 'text', required: true, admin: { description: 'collection:id, напр. content:123' } },
    { name: 'emoji', type: 'text', required: true },
    {
      name: 'count',
      type: 'number',
      required: true,
      defaultValue: 0,
      min: 0,
      max: Number.MAX_SAFE_INTEGER,
      validate: (value: unknown) =>
        (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) ||
        'Use a non-negative whole number.',
    },
  ],
}

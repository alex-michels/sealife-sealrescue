import type { CollectionConfig } from 'payload'
import { isEditor, isEditorField, readPublishedOrStaff } from '../access/roles'

import { descriptionProvenance } from '../fields/provenance'
import { bindDescriptionReview } from '../rescue/descriptionReview'
import { bindFieldChecks, checkFields } from '../rescue/verification'

export const RescueCenters: CollectionConfig = {
  slug: 'rescue-centers',
  versions: { drafts: true },
  hooks: { beforeChange: [bindDescriptionReview, bindFieldChecks] },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'country', 'status', 'lastCheckedAt', 'verificationScore'],
    description: 'Каталог реабилитационных центров (sealrescue.info). Поддерживается Агентом-1.',
  },
  access: {
    read: readPublishedOrStaff,
    // Агенты НЕ пишут в прод напрямую (CLAUDE.md §1–2): изменения центров идут
    // через agent-proposals → ревью человека. Прямая запись — только людям-редакторам.
    create: isEditor,
    update: isEditor,
    delete: isEditor,
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
      admin: {
        description: 'НЕ переводится — имя центра одинаково во всех локалях (правило глоссария).',
      },
    },
    { name: 'slug', type: 'text', required: true, unique: true },
    {
      type: 'row',
      fields: [
        { name: 'country', type: 'text', required: true },
        { name: 'region', type: 'text' },
      ],
    },
    { name: 'website', type: 'text' },
    {
      name: 'websiteStatus',
      type: 'select',
      defaultValue: 'unknown',
      options: ['unknown', 'working', 'broken'],
      admin: { description: 'Доступность сайта. Не определяет статус работы центра.' },
    },
    {
      name: 'emergencyPhone',
      type: 'text',
      admin: {
        description:
          'Только выделенный экстренный номер. Не дублируйте общий телефон без подтверждения.',
      },
    },
    {
      name: 'operatingHours',
      type: 'textarea',
      localized: true,
      admin: { description: 'Укажите местное время, часовой пояс и к какой линии относятся часы.' },
    },
    { name: 'serviceArea', type: 'textarea', localized: true },
    {
      name: 'dispatchOnly',
      type: 'checkbox',
      admin: { description: 'Только выезд. Не предлагать маршрут к станции.' },
    },
    {
      name: 'operatorType',
      type: 'select',
      defaultValue: 'unknown',
      options: ['unknown', 'government', 'ngo', 'other'],
    },
    {
      type: 'row',
      fields: [
        { name: 'email', type: 'email' },
        { name: 'phone', type: 'text' },
      ],
    },
    { name: 'address', type: 'textarea' },
    { name: 'location', type: 'point', label: 'Координаты [lng, lat]' },
    {
      name: 'socialLinks',
      type: 'array',
      labels: { singular: 'Соцсеть', plural: 'Соцсети' },
      admin: {
        description:
          'Соцсети центра: Instagram / Facebook / TikTok / LinkedIn / YouTube / VK / Telegram / X.',
      },
      fields: [
        {
          name: 'platform',
          type: 'select',
          required: true,
          options: [
            'instagram',
            'facebook',
            'tiktok',
            'linkedin',
            'youtube',
            'vk',
            'telegram',
            'x',
            'other',
          ],
        },
        { name: 'url', type: 'text', required: true },
      ],
    },
    {
      name: 'operatingLanguages',
      type: 'select',
      hasMany: true,
      options: ['ru', 'en', 'de', 'other'],
    },
    { name: 'description', type: 'richText', localized: true },
    descriptionProvenance(),
    {
      name: 'status',
      type: 'select',
      // Keep operational status distinct from Payload's generated draft _status enum.
      enumName: 'rescue_center_operating_status',
      required: true,
      defaultValue: 'needs_check',
      options: [
        { label: 'Активен', value: 'active' },
        { label: 'Не подтверждён', value: 'unconfirmed' },
        { label: 'Ссылка сломана (старые записи)', value: 'link_broken' },
        { label: 'Требует проверки', value: 'needs_check' },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'verificationScore', type: 'number', min: 0, max: 1 },
        { name: 'lastCheckedAt', type: 'date' },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'verifiedByAgentAt',
          type: 'date',
          admin: { description: 'Показываем на странице: «Проверено агентом».' },
        },
        {
          name: 'verifiedByHumanAt',
          type: 'date',
          admin: { description: 'Показываем на странице: «Проверено человеком».' },
        },
      ],
    },
    { name: 'sources', type: 'relationship', relationTo: 'sources', hasMany: true },
    {
      name: 'fieldChecks',
      access: { read: isEditorField },
      type: 'array',
      maxRows: 15,
      admin: {
        description:
          'Одна проверка на поле и язык. Для часов, описания и зоны выберите текущую локаль, для остальных полей shared. Укажите официальный источник из списка выше. При повторной проверке обновите дату и время.',
      },
      fields: [
        { name: 'field', type: 'select', required: true, options: [...checkFields] },
        {
          name: 'scope',
          type: 'select',
          required: true,
          options: ['shared', 'en', 'ru'],
          defaultValue: 'shared',
        },
        { name: 'source', type: 'relationship', relationTo: 'sources', required: true },
        {
          name: 'checkedAt',
          type: 'date',
          required: true,
          admin: { date: { pickerAppearance: 'dayAndTime' } },
        },
        { name: 'confidence', type: 'number', required: true, min: 0, max: 1 },
        { name: 'fingerprint', type: 'text', admin: { hidden: true, readOnly: true } },
      ],
    },
  ],
}

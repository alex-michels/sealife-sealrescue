import type { CollectionConfig } from 'payload'
import { isEditor, isEditorField, canCreateContent, canUpdateContent } from '../access/roles'
import { translationEndpoints } from '../endpoints/translation'
import { guardTranslation, guardTranslatorRun } from '../hooks/translationAgent'
import { guardSeoRun } from '../hooks/seoRun'
import { guardComplianceRun, isComplianceWorker } from '../hooks/complianceRun'
import { guardProposalLifecycle } from '../hooks/proposalLifecycle'
import { proposalReview } from '../endpoints/proposalReview'

/**
 * AgentProposal — СЕРДЦЕ human-in-the-loop.
 * Агент СОЗДАЁТ предложение; статус approve/reject меняет ТОЛЬКО человек (isEditor).
 */
export const AgentProposals: CollectionConfig = {
  slug: 'agent-proposals',
  hooks: { beforeChange: [guardProposalLifecycle, guardTranslation] },
  endpoints: [proposalReview, ...translationEndpoints],
  admin: {
    useAsTitle: 'summary',
    defaultColumns: ['summary', 'proposalType', 'status', 'confidence', 'createdAt'],
    description: 'Очередь на ревью. Агенты предлагают — человек решает.',
  },
  access: {
    read: ({req:{user}}) => {
      if (!user) return false
      if (user.role === 'viewer' || user.role === 'translator') return { proposalType: { not_equals: 'stale_translation' } }
      return true
    },
    create: canCreateContent,   // в т.ч. агенты
    update: isEditor,           // approve/reject — только человек
    delete: isEditor,
  },
  fields: [
    { name: 'summary', type: 'text', required: true },
    {
      name: 'proposalType',
      type: 'select',
      required: true,
      options: [
        { label: 'Обновление центра', value: 'center_update' },
        { label: 'Новый центр', value: 'new_center' },
        { label: 'Черновик новости', value: 'news_draft' },
        { label: 'Сломанная ссылка', value: 'broken_link' },
        { label: 'Устаревший перевод', value: 'stale_translation' },
        { label: 'SEO-предложение', value: 'seo_suggestion' },
        { label: 'Другое', value: 'other' },
      ],
    },
    { name: 'targetCollection', type: 'text', admin: { description: 'slug целевой коллекции, напр. rescue-centers' } },
    { name: 'targetId', type: 'text', admin: { description: 'id целевого документа (если обновление)' } },
    { name: 'diff', type: 'json', admin: { description: 'Что меняется: { field: { from, to } }' } },
    { name: 'evidence', type: 'json', admin: { description: 'Доказательства: URL, снапшот HTML, цитаты' } },
    {
      // M2-T06 + требование владельца 2026-07-26: агент ходит в интернет и ОБЯЗАН
      // перепроверять факты. Инвариант «непустой sources[]» жил только в прозе — предложение
      // без источников было валидным. Теперь это отклоняет схема (CLAUDE.md инвариант №6:
      // жёсткие ограничения — в коде, а не в доке).
      name: 'sources',
      type: 'relationship',
      relationTo: 'sources',
      hasMany: true,
      required: true,
      minRows: 1,
      admin: {
        description:
          'Чем подтверждено предложение. Минимум один источник — предложение без источников ' +
          'схемой не принимается.',
      },
    },
    { name: 'confidence', type: 'number', min: 0, max: 1 },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending',
      // Статус меняет ТОЛЬКО человек: агент-созданное предложение принудительно остаётся 'pending'.
      access: { create: isEditorField, update: isEditorField },
      options: [
        { label: 'Ожидает', value: 'pending' },
        { label: 'Одобрено', value: 'approved' },
        { label: 'Отклонено', value: 'rejected' },
        { label: 'Применено', value: 'applied' },
      ],
    },
    { name: 'reviewerNotes', type: 'textarea' },
    { name: 'agentRun', type: 'relationship', relationTo: 'agent-runs' },
  ],
}

/**
 * AgentRun — audit log прогонов + контроль бюджета (cost).
 */
export const AgentRuns: CollectionConfig = {
  slug: 'agent-runs',
  hooks: { beforeChange: [guardComplianceRun, guardSeoRun, guardTranslatorRun] },
  admin: {
    useAsTitle: 'agentName',
    defaultColumns: ['agentName', 'status', 'startedAt', 'proposalsCreated', 'cost'],
  },
  access: {
    read: ({ req: { user } }) => {
      if (!user) return false
      if (user.role === 'editor' || user.role === 'admin') return true
      if (isComplianceWorker(user)) return { agentName: { equals: 'compliance' } }
      return { agentName: { not_in: ['seo', 'compliance'] } }
    },
    create: canCreateContent,
    update: canUpdateContent,
    delete: async (args) => (await isEditor(args)) ? { agentName: { not_equals: 'compliance' } } : false,
  },
  fields: [
    {
      name: 'agentName',
      type: 'select',
      required: true,
      options: [
        { label: 'Researcher / факт-чекер', value: 'researcher' },
        { label: 'Content Admin', value: 'content_admin' },
        { label: 'Translator', value: 'translator' },
        { label: 'SysAdmin', value: 'sysadmin' },
        { label: 'SEO', value: 'seo' },
        { label: 'Security and Compliance', value: 'compliance' },
      ],
    },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'running',
      options: ['running', 'success', 'failed'],
    },
    {
      type: 'row',
      fields: [
        { name: 'startedAt', type: 'date' },
        { name: 'finishedAt', type: 'date' },
      ],
    },
    { name: 'complianceWindow', type: 'text', unique: true, admin: { readOnly: true, description: 'M3-T04 · начало полумесяца UTC' } },
    { name: 'proposalsCreated', type: 'number', defaultValue: 0 },
    { name: 'cost', type: 'number', admin: { description: 'Стоимость прогона, USD (бюджет-контроль AI API).' } },
    {
      name: 'logs',
      type: 'json',
      access: {
        read: ({ req: { user }, doc }) =>
          user?.role === 'admin' || user?.role === 'editor' ||
          (Boolean(doc?.agentName) && doc?.agentName !== 'seo' &&
            (doc?.agentName !== 'compliance' || isComplianceWorker(user))),
      },
    },
  ],
}

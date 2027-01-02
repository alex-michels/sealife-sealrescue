import {
  APIError,
  type CollectionBeforeChangeHook,
  type CollectionConfig,
  type FieldAccess,
} from 'payload'
import { contributorDraft } from './contributorDraft'
import { isEditorField } from '../access/roles'
import { descriptionProvenance } from '../fields/provenance'
import {
  catalogReview,
  localeRevision,
  type Catalog,
  type LocalizedRecord,
} from '../content/translationReview'

const staff: FieldAccess = ({ req }) =>
  ['editor', 'admin', 'translator'].includes(req.user?.role ?? '')
const readOnly = { read: staff, create: () => false, update: () => false }
const record = (v: unknown): LocalizedRecord =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as LocalizedRecord) : {}

function tracking(slug: Catalog): CollectionBeforeChangeHook {
  return async ({ req, originalDoc, data }) => {
    const ru = req.locale === 'ru'
    const original = record(originalDoc)
    const current = { ...original, ...data } as LocalizedRecord
    const id = original.id
    const user = req.user
    const editor = user?.role === 'admin' || user?.role === 'editor'
    const now = new Date().toISOString()
    const approved = editor && ru && data.approveTranslation === true
    const result: LocalizedRecord = { ...data }
    delete result.approveTranslation
    if (user?.role === 'agent' || user?.role === 'translator') result._status = 'draft'
    // Keep both sides in the same DB transaction without sharing req.locale.
    const other =
      typeof id === 'number'
        ? record(
            await req.payload.findByID({
              collection: slug,
              id,
              locale: ru ? 'en' : 'ru',
              depth: 0,
              fallbackLocale: false,
              draft: true,
              overrideAccess: true,
              ...(req.transactionID && { req: { transactionID: req.transactionID } }),
            }),
          )
        : {}
    const en = ru ? other : current
    const target = ru ? current : other
    const prior = original.translationReview ?? other.translationReview
    const updated = catalogReview({
      catalog: slug,
      en,
      ru: target,
      prior,
      reviewer: approved ? user.id : undefined,
      now,
      targetSave: ru,
    })
    if (approved && !updated.complete) {
      throw new APIError(
        'Check the English source and every translated field before approving the Russian translation.',
        400,
      )
    }
    result.translationReview = updated.stamp
    result.translationStatus = updated.status
    // Saving a translation and authorizing publication are separate editor actions.
    // Do not block a shared rescue contact change or remove an existing stale translation.
    const language = ru ? 'ru' : 'en'
    const before = localeRevision(slug, original, language)
    const after = localeRevision(slug, current, language)
    const changed = before !== after
    const awaiting = updated.stamp && (!updated.stamp.reviewedAt || !updated.stamp.reviewedBy)
    if (
      editor &&
      updated.status !== 'current' &&
      ((ru && after && changed) || (awaiting && original._status === 'draft'))
    ) {
      if (data._status === 'published')
        throw new APIError('Review the Russian translation before publishing.', 400)
      result._status = 'draft'
    }
    const p = record(result.provenance)
    if (slug === 'rescue-centers') {
      // The separate field-check and attribution hooks remain authoritative for rescue data.
      if (approved && target.description) result.provenance = { ...p, humanReviewed: true }
      return result
    }
    const previous = record(original.provenance)
    const fresh = !!(
      after &&
      editor &&
      (approved || (!ru && p.humanReviewed === true && previous.humanReviewed !== true))
    )
    const keep = !!(after && !changed && previous.humanReviewed && p.humanReviewed !== false)
    result.provenance = {
      ...previous,
      ...p,
      humanReviewed: fresh || keep,
      reviewedBy: fresh ? user?.id : keep ? previous.reviewedBy : null,
      reviewedAt: fresh ? now : keep ? previous.reviewedAt : null,
      ...(changed && previous.aiChecked ? { aiChecked: false } : {}),
    }
    return result
  }
}

/** No collection can enable this for an arbitrary slug or for the existing content tracker. */
export function withCatalogTranslations(config: CollectionConfig): CollectionConfig {
  const slug = config.slug
  if (slug !== 'species' && slug !== 'quizzes' && slug !== 'games' && slug !== 'rescue-centers')
    throw Error('Unsupported collection')
  const gameFields = []
  if (slug === 'games') {
    const group = descriptionProvenance()
    group.admin = { description: 'Происхождение текста игры на выбранном языке.' }
    gameFields.push(group)
  }
  return {
    ...config,
    hooks: {
      ...config.hooks,
      beforeOperation: [contributorDraft, ...(config.hooks?.beforeOperation ?? [])],
      beforeChange: [tracking(slug), ...(config.hooks?.beforeChange ?? [])],
    },
    fields: [
      ...config.fields,
      ...gameFields,
      {
        name: 'translationStatus',
        type: 'text',
        index: true,
        access: readOnly,
        admin: { position: 'sidebar', readOnly: true, description: 'EN → RU' },
      },
      { name: 'translationReview', type: 'json', access: readOnly, admin: { hidden: true } },
      {
        name: 'approveTranslation',
        type: 'checkbox',
        virtual: true,
        defaultValue: false,
        label: { en: 'I reviewed the Russian translation', ru: 'Я проверил перевод на русский' },
        access: { create: isEditorField, update: isEditorField, read: isEditorField },
        admin: {
          position: 'sidebar',
          description: {
            en: 'In RU, compare every field with EN. Check once and save the draft. Publish separately.',
            ru: 'В локали RU сверьте поля с EN, отметьте проверку и сохраните черновик. Публикация отдельно.',
          },
        },
      },
    ],
  }
}

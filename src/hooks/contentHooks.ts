import type { CollectionBeforeChangeHook, CollectionSlug, PayloadRequest } from 'payload'
import { defaultLocale, targetLocales, type Locale } from '../i18n/config'
import { nextPublishedAt } from '../content/publishedAt'
import {
  coverageOf,
  onSourceChanged,
  onTranslationSaved,
  sourceHashOf,
  summarizeTranslation,
  TRANSLATED_FIELDS,
  hasText,
  type LocaleStatusRow,
  type TranslatableDoc,
} from '../content/localeStatus'

// Исходная локаль и целевые локали перевода берутся из единого источника
// (src/i18n/config.ts). DE добавляется там одной строкой — здесь ничего менять не надо.
const SOURCE_LOCALE: Locale = defaultLocale
const TARGET_LOCALES: Locale[] = targetLocales

/**
 * Агенты публиковать не могут: любое изменение от роли 'agent'
 * принудительно остаётся черновиком. Это и есть human-in-the-loop на уровне БД.
 */
export const forceAgentDrafts: CollectionBeforeChangeHook = ({ data, req }) => {
  if (req.user?.role === 'agent') {
    return { ...data, _status: 'draft' }
  }
  return data
}

/** Переводимые поля документа в одной локали (data поверх originalDoc — partial-update). */
const translatableOf = (data: Record<string, unknown>, originalDoc?: Record<string, unknown>) =>
  Object.fromEntries(
    TRANSLATED_FIELDS.map((f) => [f, data[f] === undefined ? originalDoc?.[f] : data[f]]),
  ) as TranslatableDoc

/**
 * Прочитать документ в ДРУГОЙ локали, чем та, в которой идёт запись.
 *
 * Для двух локалей, сохраняемых в одной транзакции, соседний черновик ещё невидим
 * другим соединениям. Передаём только transactionID. Передача исходного req целиком
 * смешивала локали и меняла req.locale вызывающего кода.
 *
 * Строго `fallbackLocale: false` — иначе исходник подменит собой отсутствующий перевод и трекер
 * объявит переведённым то, чего нет.
 *
 * Ошибку чтения глотаем: статус перевода не тот повод, по которому сохранение материала
 * должно падать.
 */
async function readInLocale(
  req: PayloadRequest,
  collection: CollectionSlug,
  id: string | number,
  locale: Locale,
): Promise<TranslatableDoc | null> {
  try {
    const doc = (await req.payload.findByID({
      collection,
      id,
      locale,
      ...(req.transactionID && { req: { transactionID: req.transactionID } }),
      fallbackLocale: false,
      draft: true,
      depth: 0,
      overrideAccess: true,
    })) as unknown as Record<string, unknown>
    return translatableOf(doc)
  } catch {
    return null
  }
}

/**
 * Трекинг актуальности перевода (Roadmap **CR-15**). Вся логика — в `src/content/localeStatus.ts`,
 * здесь только сбор данных из запроса.
 *
 * Хук видит документ в ОДНОЙ локали (`req.locale`), поэтому у него две ветки:
 *  - пишут исходник → пересчитать, не уехал ли он от переводов;
 *  - пишут перевод → зафиксировать, от какой версии исходника он сделан (тот самый писатель,
 *    которого не было и без которого статус вечно залипал в `stale`).
 *
 * Соседнюю локаль приходится дочитывать отдельным запросом: в `data`/`originalDoc` лежит только
 * текущая. Запрос идёт через `req`, то есть внутри той же транзакции.
 */
export const trackTranslationStatus: CollectionBeforeChangeHook = async ({
  data,
  req,
  originalDoc,
  collection,
}) => {
  const locale: Locale = req.locale && req.locale !== 'all' ? (req.locale as Locale) : SOURCE_LOCALE
  const id = originalDoc?.id as string | number | undefined
  const slug = collection.slug as CollectionSlug
  const current = translatableOf(data, originalDoc)
  // The form may carry an older version of the tracking fields. Only trust persisted rows.
  const existing: LocaleStatusRow[] = Array.isArray(originalDoc?.localeStatus)
    ? originalDoc.localeStatus
    : []
  const changes = { ...data }
  delete changes.localeStatus
  delete changes.translationStatus

  const withSummary = (localeStatus: LocaleStatusRow[]) => ({
    ...changes,
    localeStatus,
    translationStatus: summarizeTranslation(localeStatus, TARGET_LOCALES),
  })

  if (locale === SOURCE_LOCALE) {
    const hash = sourceHashOf(current)
    const targets = await Promise.all(
      TARGET_LOCALES.map(async (loc) => {
        // На создании перевода заведомо нет — лишний запрос не делаем.
        const other = id ? await readInLocale(req, slug, id, loc) : null
        return {
          locale: loc,
          translated: other ? TRANSLATED_FIELDS.some((f) => hasText(other[f])) : false,
        }
      }),
    )
    return withSummary(onSourceChanged(existing, hash, targets))
  }

  // Документ создают сразу в целевой локали — исходника, от которого он «переведён», ещё нет.
  if (!id) return changes
  // Metadata edits and re-saving the same text do not confirm a stale translation.
  if (sourceHashOf(current) === sourceHashOf(translatableOf(originalDoc))) {
    return existing.length ? withSummary(existing) : changes
  }
  const source = await readInLocale(req, slug, id, SOURCE_LOCALE)
  if (!source) return changes

  return withSummary(
    onTranslationSaved(
      existing,
      locale,
      sourceHashOf(source),
      coverageOf(source, current),
      new Date().toISOString(),
      TARGET_LOCALES,
    ),
  )
}

/**
 * CR-05: штамп даты публикации. Логика — чистая `nextPublishedAt` (`src/content/publishedAt.ts`),
 * здесь только подстановка «сейчас» и склейка с данными записи.
 */
export const stampPublishedAt: CollectionBeforeChangeHook = ({ data, originalDoc }) => {
  const next = nextPublishedAt(data, originalDoc, new Date().toISOString())
  return next ? { ...data, publishedAt: next } : data
}

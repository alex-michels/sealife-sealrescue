'use client'
import { useCallback, useEffect, useState } from 'react'
import type { AgentProposal } from '@/payload-types'
import { ArticleComparison, previewArticle } from './ArticleComparison'

const copy = {
  en: {
    title: 'Agent review',
    pending: 'Pending',
    approved: 'Approved',
    rejected: 'Rejected',
    applied: 'Applied',
    loading: 'Loading proposals…',
    empty: 'No proposals in this queue.',
    error: 'Could not load proposals.',
    retry: 'Retry',
    before: 'Before',
    after: 'Proposed',
    field: 'Field',
    changes: 'Proposed changes',
    rawChanges: 'Original proposal data',
    stalePack:
      'This proposal differs from the current release or its sources. Reject it and request an updated draft.',
    evidence: 'Sources and evidence',
    news: 'English news draft. Read the original report and check the event date before approval.',
    approvedNews:
      'Check the source again before creating a draft. If the evidence has expired or changed, reject this proposal and request a fresh one.',
    subject: 'Open rescue centre',
    approve: 'Approve',
    reject: 'Reject',
    edit: 'Edit proposed values (JSON)',
    save: 'Save changes for review',
    apply: 'Apply as draft',
    notes: 'Review notes',
    confidence: 'Confidence',
    unknown: 'Not provided',
    raw: 'Open CMS record',
    warning:
      'Applying saves a draft and clears verification stamps. Review and publish the draft separately.',
    failed: 'Action failed. Reload the queue and review the current values before retrying.',
    conflict:
      'The proposal or centre changed. Reload and review the current values; nothing was overwritten.',
    invalid: 'This proposal could not be validated. Check the values and sources.',
    done: 'Saved.',
    draft: 'Open draft',
    previous: 'Previous page',
    next: 'Next page',
    filter: 'Queue status',
  },
  ru: {
    title: 'Предложения агентов',
    pending: 'Ожидают',
    approved: 'Одобрены',
    rejected: 'Отклонены',
    applied: 'Применены',
    loading: 'Загружаем предложения…',
    empty: 'В этой очереди пока нет предложений.',
    error: 'Не удалось загрузить предложения.',
    retry: 'Повторить',
    before: 'Было',
    after: 'Предложено',
    field: 'Поле',
    changes: 'Предлагаемые изменения',
    rawChanges: 'Исходные данные предложения',
    stalePack:
      'Предложение расходится с текущей версией или источниками. Отклоните его и запросите новый черновик.',
    evidence: 'Источники и доказательства',
    news: 'Черновик новости на английском. Прочитайте оригинал и проверьте дату события перед одобрением.',
    approvedNews:
      'Снова сверьте источник перед созданием черновика. Если данные изменились или срок проверки истёк, отклоните это предложение и запросите новое.',
    subject: 'Открыть карточку центра',
    approve: 'Одобрить',
    reject: 'Отклонить',
    edit: 'Изменить значения (JSON)',
    save: 'Сохранить на повторное ревью',
    apply: 'Применить как черновик',
    notes: 'Заметки ревьюера',
    confidence: 'Уверенность',
    unknown: 'Не указана',
    raw: 'Открыть запись CMS',
    warning:
      'Применение сохраняет черновик и сбрасывает отметки проверки. Проверьте и опубликуйте черновик отдельно.',
    failed:
      'Не удалось выполнить действие. Обновите очередь и проверьте текущие значения перед повтором.',
    conflict:
      'Предложение или центр изменились. Обновите данные и проверьте текущие значения; ничего не перезаписано.',
    invalid: 'Не удалось подтвердить предложение. Проверьте значения и источники.',
    done: 'Сохранено.',
    draft: 'Открыть черновик',
    previous: 'Предыдущая страница',
    next: 'Следующая страница',
    filter: 'Статус очереди',
  },
}
type Language = keyof typeof copy
type JsonRecord = Record<string, unknown>
const record = (value: unknown): JsonRecord =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as JsonRecord) : {}
const json = (value: unknown) => JSON.stringify(value ?? null, null, 2)
const buttonClass = 'btn btn--style-secondary btn--size-small'

export function ProposalQueue({ language }: { language: Language }) {
  const t = copy[language]
  const [status, setStatus] = useState('pending')
  const [page, setPage] = useState(1)
  const [docs, setDocs] = useState<AgentProposal[]>([])
  const [hasNext, setHasNext] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const load = useCallback(
    (signal?: AbortSignal) => {
      const query = new URLSearchParams({
        'where[status][equals]': status,
        limit: '10',
        page: String(page),
        depth: '0',
        sort: '-createdAt',
      })
      return fetch(`/api/agent-proposals?${query}`, {
        signal,
        credentials: 'same-origin',
        cache: 'no-store',
      })
        .then((response) => {
          if (!response.ok) throw new Error('load')
          return response.json()
        })
        .then((data) => {
          if (!signal?.aborted) {
            setError(false)
            setDocs(data.docs)
            setHasNext(data.hasNextPage)
          }
        })
        .catch(() => {
          if (!signal?.aborted) setError(true)
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false)
        })
    },
    [page, status],
  )
  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])
  return (
    <section>
      <h1>{t.title}</h1>
      <p>{t.warning}</p>
      <label>
        {t.filter}{' '}
        <select
          value={status}
          onChange={(event) => {
            setLoading(true)
            setStatus(event.target.value)
            setPage(1)
          }}
        >
          {(['pending', 'approved', 'rejected', 'applied'] as const).map((value) => (
            <option key={value} value={value}>
              {t[value]}
            </option>
          ))}
        </select>
      </label>
      {loading ? (
        <p role="status">{t.loading}</p>
      ) : error ? (
        <div role="alert">
          <p>{t.error}</p>
          <button className={buttonClass} onClick={() => void load()}>
            {t.retry}
          </button>
        </div>
      ) : docs.length === 0 ? (
        <p>{t.empty}</p>
      ) : (
        docs.map((doc) => (
          <ProposalCard
            key={`${doc.id}-${doc.updatedAt}`}
            doc={doc}
            language={language}
            reload={() => void load()}
          />
        ))
      )}
      <nav aria-label={t.title}>
        <button
          className={buttonClass}
          disabled={loading || page === 1}
          onClick={() => {
            setLoading(true)
            setPage(page - 1)
          }}
        >
          {t.previous}
        </button>{' '}
        <button
          className={buttonClass}
          disabled={loading || !hasNext}
          onClick={() => {
            setLoading(true)
            setPage(page + 1)
          }}
        >
          {t.next}
        </button>
      </nav>
    </section>
  )
}

function ProposalCard({
  doc,
  language,
  reload,
}: {
  doc: AgentProposal
  language: Language
  reload: () => void
}) {
  const t = copy[language]
  const translation = doc.proposalType === 'stale_translation'
  const changes = Object.entries(record(doc.diff)).map(([field, value]) => ({
    field,
    from: record(value).from,
    to: record(value).to,
  }))
  const evidence = record(doc.evidence)
  const pack = doc.proposalType === 'other' && evidence.format === 'editorial-v1'
  const articlePack = pack && doc.targetCollection === 'content'
  const article = articlePack ? previewArticle(doc) : null
  const outdated = articlePack && !article
  const news = doc.proposalType === 'news_draft'
  const sources = Array.isArray(evidence.sources) ? evidence.sources.map(record) : []
  const claims = Array.isArray(evidence.claims) ? evidence.claims.map(record) : []
  const [values, setValues] = useState(
    json(Object.fromEntries(changes.map((change) => [change.field, change.to]))),
  )
  const [notes, setNotes] = useState(doc.reviewerNotes ?? '')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [targetId, setTargetId] = useState<string | number | null>(
    doc.status === 'applied' ? (doc.targetId ?? null) : null,
  )
  async function act(action: string) {
    setBusy(true)
    setMessage('')
    try {
      const response = await fetch(`/api/agent-proposals/${doc.id}/review`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          expectedUpdatedAt: doc.updatedAt,
          notes,
          ...(action === 'edit' ? { values: JSON.parse(values) as unknown } : {}),
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        setMessage(
          pack && ['invalid_editorial_entry', 'source_changed'].includes(data.error)
            ? t.stalePack
            : ['proposal_changed', 'target_changed'].includes(data.error)
              ? t.conflict
              : response.status === 422
                ? t.invalid
                : t.failed,
        )
        return
      }
      if (action === 'apply') {
        setTargetId(data.targetId)
        setMessage(t.done)
      } else reload()
    } catch {
      setMessage(t.failed)
    } finally {
      setBusy(false)
    }
  }
  return (
    <article style={{ marginBlock: '2rem' }} aria-label={doc.summary}>
      <h2>{doc.summary}</h2>
      {news && evidence.kind === 'content-admin-v1' && (
        <fieldset>
          <legend>{language === 'ru' ? 'Тексты для соцсетей' : 'Social copy'}</legend>
          <p>
            {language === 'ru'
              ? 'Сначала опубликуйте новость вручную и проверьте ссылку. Отправка в соцсети выполняется отдельно.'
              : 'Publish the article manually and verify the link before sharing. Posting is a separate step.'}
          </p>
          {(['vk', 'telegram'] as const).map((key) => {
            const value = record(record(doc.diff)[key]).to
            return typeof value === 'string' ? (
              <label key={key} style={{ display: 'block' }}>
                {key === 'vk' ? 'VK' : 'Telegram'}
                <textarea
                  style={{ width: '100%' }}
                  readOnly
                  rows={6}
                  value={value}
                  aria-label={key === 'vk' ? 'VK' : 'Telegram'}
                />
              </label>
            ) : null
          })}
        </fieldset>
      )}
      {news && (
        <p>
          {doc.status === 'pending' && t.news}
          {doc.status === 'approved' && !targetId && t.approvedNews}{' '}
          {typeof evidence.centerId === 'number' && Number.isSafeInteger(evidence.centerId) && (
            <a href={`/admin/collections/rescue-centers/${evidence.centerId}`}>{t.subject}</a>
          )}
        </p>
      )}
      <p>
        {t.confidence}:{' '}
        {typeof doc.confidence === 'number' ? `${Math.round(doc.confidence * 100)}%` : t.unknown} ·{' '}
        <a href={`/admin/collections/agent-proposals/${doc.id}`}>{t.raw}</a>
      </p>
      {translation && (
        <p>
          {language === 'ru'
            ? 'Слева оригинал EN, справа предложение RU. Проверьте цитаты и варианты терминов. Уверенность отражает доверие к источникам.'
            : 'EN source on the left, RU proposal on the right. Check quotes and glossary choices. Confidence reflects source trust.'}{' '}
          <a
            href={
              '/admin/translations?collection=content&id=' + encodeURIComponent(doc.targetId ?? '')
            }
          >
            {language === 'ru'
              ? 'Сравнить с текущим переводом'
              : 'Compare with the current translation'}
          </a>
        </p>
      )}
      {article && <ArticleComparison entry={article} language={language} />}
      {outdated && (doc.status === 'pending' || doc.status === 'approved') && (
        <p role="alert">{t.stalePack}</p>
      )}
      {articlePack ? (
        <details>
          <summary>{t.rawChanges}</summary>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{json(doc.diff)}</pre>
        </details>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table>
            <caption>{t.changes}</caption>
            <thead>
              <tr>
                <th scope="col">{t.field}</th>
                <th scope="col">{translation ? 'EN' : t.before}</th>
                <th scope="col">{translation ? 'RU' : t.after}</th>
              </tr>
            </thead>
            <tbody>
              {changes.map((change) => (
                <tr key={change.field}>
                  <th scope="row">{change.field}</th>
                  <td>
                    <pre style={{ whiteSpace: 'pre-wrap' }}>{json(change.from)}</pre>
                  </td>
                  <td>
                    <pre style={{ whiteSpace: 'pre-wrap' }}>{json(change.to)}</pre>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {translation && Array.isArray(evidence.hints) && evidence.hints.length > 0 && (
        <details>
          <summary>
            {language === 'ru' ? 'Глоссарий и варианты' : 'Glossary and alternatives'}
          </summary>
          {evidence.hints.map(record).map((entry, index) => (
            <div key={index}>
              <strong>{String(entry.id)}</strong>
              {Array.isArray(entry.hints) &&
                entry.hints.map(record).map((hint, i) => (
                  <ul key={i}>
                    {Array.isArray(hint.options) &&
                      hint.options.map(record).map((option, j) => (
                        <li key={j}>
                          <span lang="en">{String(hint.english)}</span> →{' '}
                          <span lang="ru">{String(option.russian)}</span>{' '}
                          {Array.isArray(option.variants) && option.variants.join(', ')}{' '}
                          {String(option.note ?? '')}
                        </li>
                      ))}
                  </ul>
                ))}
            </div>
          ))}
        </details>
      )}
      {!articlePack && (
        <>
          <h3>{t.evidence}</h3>
          <ul>
            {sources.map((source, index) => (
              <li key={index}>
                {typeof source.url === 'string' && /^https?:\/\//.test(source.url) && (
                  <a href={source.url} target="_blank" rel="noopener noreferrer">
                    {source.url}
                  </a>
                )}
                {typeof source.checkedAt === 'string' && (
                  <p>
                    <time dateTime={source.checkedAt}>{source.checkedAt}</time>
                  </p>
                )}
                {claims
                  .filter((claim) => claim.sourceId === source.sourceId)
                  .map((claim, claimIndex) => (
                    <blockquote key={claimIndex}>
                      {typeof claim.quote === 'string' ? claim.quote : ''}
                    </blockquote>
                  ))}
              </li>
            ))}
          </ul>
        </>
      )}
      <details>
        <summary>{t.raw}</summary>
        <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{json(doc.evidence)}</pre>
      </details>
      {translation && !targetId && (doc.status === 'pending' || doc.status === 'approved') && (
        <fieldset disabled={busy}>
          <label>
            {t.notes}
            <textarea
              value={notes}
              maxLength={2000}
              onChange={(event) => setNotes(event.target.value)}
            />
          </label>
          <button
            className={buttonClass}
            onClick={() => void act(doc.status === 'pending' ? 'approve' : 'apply')}
          >
            {doc.status === 'pending' ? t.approve : t.apply}
          </button>{' '}
          <button className={buttonClass} onClick={() => void act('reject')}>
            {t.reject}
          </button>
        </fieldset>
      )}
      {!translation && !targetId && doc.status !== 'applied' && (
        <fieldset disabled={busy}>
          <label>
            {t.notes}
            <textarea
              value={notes}
              maxLength={2000}
              onChange={(event) => setNotes(event.target.value)}
            />
          </label>
          {!pack && !news && (
            <details>
              <summary>{t.edit}</summary>
              <textarea
                aria-label={t.edit}
                value={values}
                rows={8}
                onChange={(event) => setValues(event.target.value)}
              />
              <button className={buttonClass} onClick={() => void act('edit')}>
                {t.save}
              </button>
            </details>
          )}
          {!outdated && doc.status === 'pending' && (
            <button className={buttonClass} onClick={() => void act('approve')}>
              {t.approve}
            </button>
          )}{' '}
          {!outdated && doc.status === 'approved' && (
            <button className={buttonClass} onClick={() => void act('apply')}>
              {t.apply}
            </button>
          )}{' '}
          {(doc.status === 'pending' || ((pack || news) && doc.status === 'approved')) && (
            <button className={buttonClass} onClick={() => void act('reject')}>
              {t.reject}
            </button>
          )}
        </fieldset>
      )}
      {message && <p role="status">{message}</p>}
      {targetId && (
        <p>
          <a
            href={`/admin/collections/${doc.targetCollection === 'content' || doc.targetCollection === 'quizzes' ? doc.targetCollection : 'rescue-centers'}/${encodeURIComponent(String(targetId))}${translation ? '?locale=ru' : ''}`}
          >
            {t.draft}
          </a>
        </p>
      )}
    </article>
  )
}

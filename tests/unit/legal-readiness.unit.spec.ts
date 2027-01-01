import { expect, it } from 'vitest'
import { routeLocales } from '@/i18n/config'
import { legalDocs } from '@/site/legal'
import { legalReadiness, type LegalSnapshot } from '@/site/legalReadiness'

function fixture(): LegalSnapshot {
  const docs = structuredClone(legalDocs)
  for (const lang of routeLocales) {
    docs.legalNotice[lang].sections = [
      { paragraphs: ['Editorial fixture', 'Test street 1', '10101 Test City'] },
      {
        paragraphs: [
          'E-Mail: team@operator.test',
          'Verantwortlich i.S.d. § 18 Abs. 2 MStV: Test Editor, Test street 1',
        ],
      },
    ]
    docs.privacy[lang].sections = [{ paragraphs: ['Fixture privacy'] }]
    docs.terms[lang].sections = [{ paragraphs: ['Fixture terms'] }]
  }
  return { docs, warnings: { ru: '', en: '', de: '' } }
}

it('EU-07 · keeps drafts and placeholder values out of the readiness result', () => {
  const snapshot = fixture()
  snapshot.docs.legalNotice.ru.sections[0].paragraphs[1] = '[Street, no.]'
  snapshot.docs.legalNotice.de.sections[1].paragraphs[0] = 'E-Mail: placeholder@example.org'
  snapshot.docs.legalNotice.en.sections[1].paragraphs.pop()
  snapshot.docs.privacy.en.sections = []
  snapshot.docs.terms.ru.sections[0].paragraphs = ['https://ec.europa.eu/consumers/odr']
  snapshot.warnings.de = 'Entwurf'
  const check = legalReadiness(snapshot)
  expect(check.revision).toBeNull()
  expect(check.problems).toEqual(
    expect.arrayContaining([
      'de.draft',
      'ru.operator',
      'ru.legalNotice.placeholder',
      'de.contact',
      'en.editor',
      'en.privacy.missing',
      'ru.terms.obsolete-link',
    ]),
  )
  expect(JSON.stringify(check)).not.toMatch(/Street|@|Editor|Entwurf/)
})
it('EU-07 · rejects inconsistent operator contacts, and reviewed texts have a deterministic revision', () => {
  const snapshot = fixture()
  const pass = legalReadiness(snapshot)
  expect(pass.problems).toEqual([])
  expect(pass.revision).toMatch(/^[a-f0-9]{64}$/)
  expect(legalReadiness(fixture())).toEqual(pass)
  snapshot.docs.terms.ru.sections[0].paragraphs.push('Changed')
  expect(legalReadiness(snapshot).revision).not.toBe(pass.revision)
  snapshot.docs.legalNotice.ru.sections[1].paragraphs[0] = 'E-Mail: wrong@operator.test'
  expect(legalReadiness(snapshot).problems).toEqual(['contact.mismatch'])
})
it('EU-07 · published configuration cannot claim a revision while it still contains templates', () => {
  if (JSON.stringify(legalDocs).includes('[email@example.org]'))
    expect(legalReadiness().revision).toBeNull()
})

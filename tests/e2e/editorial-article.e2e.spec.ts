import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { getPayload } from 'payload'
import config from '../../src/payload.config'
import { article } from '../../src/agents/editorialFields'
import { packProposal } from '../../src/agents/editorialPack'
import sample from '../../docs/editorial/drafts/saimaa-seal-photo-id.json'
import { login } from '../helpers/login'

test('M1-T07 · compare each cited paragraph and retire an approval after a source changes', async ({
  page,
}) => {
  test.setTimeout(180_000)
  const payload = await getPayload({ config })
  const user = {
    email: randomUUID() + '@test.local',
    password: randomUUID(),
    role: 'editor' as const,
  }
  const editor = await payload.create({ collection: 'users', data: user })
  const sources: number[] = []
  let id: number | undefined
  try {
    const entry = article.parse(sample)
    for (const { url } of entry.sources) {
      const source = await payload.create({
        collection: 'sources',
        data: { url, type: 'manual', trustLevel: 0 },
      })
      sources.push(source.id)
    }
    const pack = packProposal(entry, sources)
    const doc = await payload.create({
      collection: 'agent-proposals',
      data: { ...pack, status: 'pending' },
      depth: 0,
    })
    id = doc.id
    await login({ page, user })
    await page.goto('http://localhost:3000/admin/agent-review')
    const card = page.getByRole('article', { name: pack.summary, exact: true })
    const row = card
      .getByRole('row')
      .filter({ has: page.getByRole('rowheader', { name: 'Paragraph 2', exact: true }) })
    await expect(row.locator('td[lang=en]')).toHaveText(entry.paragraphs[1].en)
    await expect(row.locator('td[lang=ru]')).toHaveText(entry.paragraphs[1].ru)
    await expect(row.getByRole('link')).toHaveAttribute('href', entry.sources[1].url)
    await expect(row.locator('time')).toHaveText(entry.sources[1].checkedAt)
    await expect(
      card.getByRole('row').filter({ hasText: 'Paragraph 3' }).getByRole('link'),
    ).toHaveAttribute('href', entry.sources[0].url)

    await card.getByRole('button', { name: 'Approve', exact: true }).click()
    await expect(card).toHaveCount(0)
    await page.getByRole('combobox', { name: 'Queue status' }).selectOption('approved')
    await expect(card).toBeVisible()
    await payload.update({
      collection: 'sources',
      id: sources[1],
      data: { url: 'https://' + randomUUID() + '.example/updated' },
    })
    await card.getByRole('button', { name: 'Apply as draft' }).click()
    await expect(card.getByRole('status')).toContainText(
      'differs from the current release or its sources',
    )
    await expect(card.getByRole('link', { name: 'Open draft' })).toHaveCount(0)
    await card.getByRole('textbox', { name: 'Review notes' }).fill('Request updated evidence')
    await card.getByRole('button', { name: 'Reject', exact: true }).click()
    await expect(card).toHaveCount(0)
    const rejected = await payload.findByID({ collection: 'agent-proposals', id, depth: 0 })
    expect(rejected).toMatchObject({
      status: 'rejected',
      reviewerNotes: 'Request updated evidence',
      evidence: {
        reviewHistory: [
          { action: 'approve', actorId: editor.id },
          { action: 'reject', actorId: editor.id },
        ],
      },
    })
    expect(rejected.targetId).toBeFalsy()
    const drafts = await payload.find({
      collection: 'content',
      draft: true,
      where: { slug: { equals: entry.slug } },
      depth: 0,
    })
    expect(drafts.totalDocs).toBe(0)
  } finally {
    if (id) await payload.delete({ collection: 'agent-proposals', id })
    for (const source of sources) await payload.delete({ collection: 'sources', id: source })
    await payload.delete({ collection: 'users', id: editor.id })
  }
})

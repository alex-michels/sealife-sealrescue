import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { getPayload, type Payload } from 'payload'
import config from '../../src/payload.config.js'
import type { User, UserSubmission } from '../../src/payload-types'
import { login } from '../helpers/login'

const BASE = 'http://localhost:3000'
const QUEUE = '/admin/moderation'
const marker = `private-report-${randomUUID()}`
const handle = `@contact_${randomUUID()}`
const credentials = (role: 'editor' | 'viewer') => ({
  role,
  email: `moderation-${randomUUID()}@test.local`,
  password: randomUUID(),
})
const editorLogin = credentials('editor')
const viewerLogin = credentials('viewer')
let payload: Payload
let editor: User
let viewer: User
let submission: UserSubmission

test.beforeAll(async () => {
  test.setTimeout(120_000)
  payload = await getPayload({ config })
  editor = await payload.create({ collection: 'users', data: editorLogin })
  viewer = await payload.create({ collection: 'users', data: viewerLogin })
  submission = await payload.create({
    collection: 'user-submissions',
    user: editor,
    overrideAccess: false,
    data: { submissionType: 'report', summary: marker, content: marker, contactHandle: handle },
  })
  expect(submission.status).toBe('pending')
})

test.afterEach(async ({ page }) => {
  if (page.isClosed()) return
  try {
    await page.request.post(`${BASE}/api/users/logout`, {
      headers: { Origin: BASE },
      timeout: 10_000,
    })
  } finally {
    await page.context().clearCookies()
  }
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  try {
    if (!submission) return
    await payload.delete({
      collection: 'user-submissions',
      id: submission.id,
      user: editor,
      overrideAccess: false,
    })
    // Include the deletion event. Never clear another test's journal or the shared Payload instance.
    const events = await payload.find({
      collection: 'moderation-events',
      where: { submissionId: { equals: submission.id } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
    })
    for (const { id } of events.docs)
      await payload.delete({ collection: 'moderation-events', id, overrideAccess: true })
  } finally {
    if (viewer) await payload.delete({ collection: 'users', id: viewer.id })
    if (editor) await payload.delete({ collection: 'users', id: editor.id })
  }
})

function decideUsingInitialRevision(page: Page, status: 'rejected' | 'pending') {
  return page.evaluate(
    async ({ id, expectedUpdatedAt, status }) => {
      const response = await fetch(`/api/user-submissions/${id}/moderate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, expectedUpdatedAt }),
      })
      return response.status
    },
    { id: submission.id, expectedUpdatedAt: submission.updatedAt, status },
  )
}

function expectPrivateDataAbsent(text: string) {
  // Avoid printing an entire authenticated HTML response in test output.
  expect(text.includes(marker) || text.includes(handle)).toBe(false)
}

test('M3-T07 · viewer cannot inspect the queue, read its events or decide a report', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await login({ page, user: viewerLogin })
  const statuses = await page.evaluate(async (id) => {
    const me = await fetch('/api/users/me?depth=0')
    const report = await fetch(`/api/user-submissions/${id}`)
    const history = await fetch(`/api/moderation-events?where[submissionId][equals]=${id}`)
    return { role: (await me.json()).user?.role, report: report.status, history: history.status }
  }, submission.id)
  expect(statuses.role).toBe('viewer')
  expect([403, 404]).toContain(statuses.report)
  expect(statuses.history).toBe(403)
  expect(await decideUsingInitialRevision(page, 'rejected')).toBe(403)
  await expect(page.locator(`a[href="${QUEUE}"]`)).toHaveCount(0)
  const response = await page.goto(BASE + QUEUE)
  expect([200, 404]).toContain(response?.status())
  expectPrivateDataAbsent(await response!.text())
  await expect(page.getByRole('heading', { name: 'Moderation', exact: true })).toHaveCount(0)
})

test('M3-T07 · editor approves once, history omits personal data and the report stays private', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000)
  await login({ page, user: editorLogin })
  await page.goto(BASE + QUEUE)
  await expect(page.getByRole('heading', { name: 'Moderation', exact: true })).toBeVisible()
  const card = page.getByRole('article', { name: `Submission #${submission.id}`, exact: true })
  const endpoint = `${BASE}/api/user-submissions/${submission.id}`
  const [decision] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url() === `${endpoint}/moderate` && response.request().method() === 'POST',
    ),
    card.getByRole('button', { name: 'Approve', exact: true }).click(),
  ])
  expect(decision.status()).toBe(200)
  // The RSC refresh can release the browser response immediately. The integration test
  // checks both exact response bodies on the same handler without navigation.
  await expect(card).toHaveCount(0, { timeout: 20_000 })
  expect(await decideUsingInitialRevision(page, 'pending')).toBe(409)
  await page.getByRole('link', { name: 'Approved', exact: true }).click()
  await card.getByRole('link', { name: 'View history', exact: true }).click()
  const rows = page.getByRole('table', { name: 'Moderation history' }).locator('tbody tr')
  await expect(rows).toHaveCount(2)
  await expect(rows.filter({ hasText: 'Submitted' })).toContainText(`#${submission.id}`)
  await expect(rows.filter({ hasText: 'Approved' })).toContainText(`#${submission.id}`)
  // Inspect a fresh server response, excluding initial queue data retained during SPA navigation.
  const history = await page.reload()
  expect(history?.status()).toBe(200)
  expectPrivateDataAbsent(await history!.text())

  const { docs } = await payload.find({
    collection: 'moderation-events',
    user: editor,
    overrideAccess: false,
    depth: 0,
    sort: 'id',
    where: { submissionId: { equals: submission.id } },
  })
  expectPrivateDataAbsent(JSON.stringify(docs))
  expect(docs).toMatchObject([
    { action: 'submitted', nextStatus: 'pending' },
    { action: 'approved', actorId: editor.id, previousStatus: 'pending', nextStatus: 'approved' },
  ])
  // The request fixture has its own cookie jar, independent of the editor's page.
  const anonymous = await request.get(endpoint, { maxRedirects: 0 })
  expect([401, 403, 404]).toContain(anonymous.status())
  expectPrivateDataAbsent(await anonymous.text())
})

import { expect, it, vi } from 'vitest'
import { chmod, mkdtemp, readdir, rmdir, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  collectHealth,
  notifyOwner,
  type Delivery,
  type MonitorDependencies,
} from '../../src/agents/monitor'
import { pageAddress, type SiteSnapshot } from '../../src/agents/monitorPages'
import { inspectReports, labels, workflowIdentity } from '../../src/agents/monitorReports'
import { withLedger } from '../../src/agents/monitorState'
import { siteIds } from '../../src/site/config'

const now = '2026-12-01T10:00:00Z'
const sha = 'a'.repeat(40)
const sample = { performance: 95, accessibility: 100, cls: 0, lcpMs: 620, inpMs: 45 }
const source = { headSha: sha, databaseId: 4201, attempt: 2 }
const receipt = {
  ...source,
  headBranch: 'main',
  workflowName: 'Test',
  event: 'push',
  status: 'completed',
  createdAt: now,
  conclusion: 'success',
}
const report = (file: string) => ({
  source,
  label: file.split('/')[0],
  samples: [sample, sample, sample],
  median: sample,
  failures: [],
})
const valid = async (file: string) => (file === 'run.json' ? receipt : report(file))
const sites = (): SiteSnapshot[] =>
  siteIds.map((site) => ({
    site,
    days: 50,
    robots: true,
    sitemap: true,
    checked: 33,
    homeFailures: 0,
    broken: 0,
    incomplete: false,
    examples: [],
  }))
const good: MonitorDependencies = {
  sites: async () => sites(),
  queues: async () => ({ waiting: 7, overdue: 0, stuck: 0, reports: 0, running: 1, failed: 0 }),
  performance: () => inspectReports(sha, valid),
}
const down = async () => {
  throw Error('Never show this raw message or private values.')
}
const env = { MONITOR_CHAT_ID: '32714', MONITOR_BOT_TOKEN: '321:' + 'offline_'.repeat(5) }
const chat = { id: Number(env.MONITOR_CHAT_ID), type: 'private' }
const ok = (result: unknown) => Response.json({ ok: true, result })
function harness() {
  let latest: Delivery | null = null
  const ledger = {
    read: async () => latest,
    set: async (value: Delivery) => {
      latest = value
    },
  }
  const transport = vi.fn<typeof fetch>(async (url) =>
    String(url).endsWith('/getChat') ? ok(chat) : ok({ chat, message_id: 7 }),
  )
  return { ledger, transport }
}

it('limits lookups to normalized content or legal pages on project origins', () => {
  const base = 'https://sealife.info/en'
  for (const link of [
    'http://sealife.info/en',
    'https://user@sealife.info/en',
    '//example.org/en',
    '/de/quiz',
    '/api/users',
    'javascript:alert(1)',
    '/ru/a%2Fb',
    '/ru/a/b/c',
    'https://sealife.info:444/en',
    '/en/with\\slash',
    '#fragment',
    '/ru/' + 'a'.repeat(2048),
  ]) {
    expect(pageAddress(base, link)).toBeNull()
  }
  expect(pageAddress(base, '/en/games/a?token=test#foo')).toBe('https://sealife.info/en/games/a')
  expect(pageAddress(base, 'https://sealrescue.info/de/legal-notice')).toBe(
    'https://sealrescue.info/de/legal-notice',
  )
})
it('requires a completed main Test report for the target SHA with eight named medians', async () => {
  expect(labels).toHaveLength(8)
  expect(await inspectReports(sha, valid)).toEqual({
    routes: 8,
    failures: 0,
    ciFailed: false,
    measuredAt: now,
  })
  await expect(inspectReports('b'.repeat(40), valid)).rejects.toThrow()
  await expect(inspectReports(sha, valid, 0)).rejects.toThrow()
  await expect(
    inspectReports(sha, async (file) =>
      file === 'run.json' ? { ...receipt, headBranch: 'feature' } : report(file),
    ),
  ).rejects.toThrow()
  await expect(
    inspectReports(sha, async (file) => (file.includes('detail') ? null : valid(file))),
  ).rejects.toThrow()
  await expect(
    inspectReports(sha, async (file) =>
      file === 'run.json' ? receipt : { ...report(file), median: { ...sample, cls: 1 } },
    ),
  ).rejects.toThrow()
  const bad = { ...sample, performance: 89 }
  const result = await inspectReports(sha, async (file) =>
    file === 'run.json'
      ? { ...receipt, conclusion: 'failure' }
      : file === labels[0] + '/results.json'
        ? { ...report(file), samples: [bad, bad, sample], median: bad }
        : report(file),
  )
  expect(result).toMatchObject({ failures: 1, ciFailed: true })
})
it('binds every measurement to its push, run and attempt without storing the environment', async () => {
  const env = {
    GITHUB_ACTIONS: 'true',
    GITHUB_RUN_ID: String(source.databaseId),
    GITHUB_RUN_ATTEMPT: String(source.attempt),
    GITHUB_SHA: sha,
    GITHUB_TOKEN: 'never-copy-a-token',
  }
  expect(workflowIdentity(env)).toEqual(source)
  expect(workflowIdentity({})).toBeNull()
  expect(() => workflowIdentity({ ...env, GITHUB_RUN_ID: 'not-an-id' })).toThrow()
  expect(() => workflowIdentity({ ...env, GITHUB_RUN_ATTEMPT: '0' })).toThrow()
  for (const other of [
    null,
    undefined,
    { ...source, headSha: 'b'.repeat(40) },
    { ...source, databaseId: source.databaseId - 1 },
    { ...source, attempt: source.attempt - 1 },
  ]) {
    const read = async (file: string) =>
      file === labels.at(-1) + '/results.json' ? { ...report(file), source: other } : valid(file)
    await expect(inspectReports(sha, read)).rejects.toThrow()
    expect(
      (await collectHealth({ ...good, performance: () => inspectReports(sha, read) })).codes,
    ).toEqual(['lighthouse'])
  }
})

it('preserves a failed release even when CI stopped before or during Lighthouse', async () => {
  const failed = { ...receipt, conclusion: 'failure' }
  for (const available of [0, 3]) {
    const read = async (file: string) => {
      if (file === 'run.json') return failed
      if (labels.slice(0, available).includes(file.split('/')[0])) return report(file)
      throw Error('unavailable/private-path')
    }
    const result = await collectHealth({ ...good, performance: () => inspectReports(sha, read) })
    expect(result.codes).toEqual(['ci', 'lighthouse'])
    expect(result.lighthouse).toEqual({
      ciFailed: true,
      routes: 0,
      failures: null,
      measuredAt: null,
    })
    expect(JSON.stringify(result)).not.toContain('private-path')
    const { ledger, transport } = harness()
    expect(await notifyOwner(result, ledger, env, transport)).toBe('sent')
    expect(transport.mock.calls[1][1]?.body).toContain('GitHub Actions')
    expect(transport.mock.calls[1][1]?.body).toContain('Lighthouse')
    expect(await notifyOwner(result, ledger, env, transport)).toBe('unchanged')
  }
})

it('does not attribute another branch or release failure to the active build', async () => {
  for (const update of [
    { headSha: 'b'.repeat(40) },
    { headBranch: 'feature' },
    { event: 'pull_request' },
    { status: 'in_progress' },
    { workflowName: 'Other' },
    { attempt: 0 },
  ]) {
    const read = vi.fn(async () => ({ ...receipt, conclusion: 'failure', ...update }))
    const result = await collectHealth({ ...good, performance: () => inspectReports(sha, read) })
    expect(read).toHaveBeenCalledTimes(1)
    expect(result.codes).toEqual(['lighthouse'])
  }
})

it('isolates missing checks, unusual aggregates and unhealthy routes from private errors', async () => {
  expect((await collectHealth(good)).codes).toEqual([])
  const result = await collectHealth({
    sites: down,
    performance: down,
    queues: async () => ({ waiting: 0, overdue: 2 }),
  })
  expect(result.codes).toEqual(['browser', 'database', 'lighthouse'])
  expect(JSON.stringify(result)).not.toContain('raw message')
  const pages = sites()
  Object.assign(pages[1], {
    days: 12,
    robots: false,
    sitemap: false,
    incomplete: true,
    homeFailures: 1,
    broken: 2,
  })
  const health = await collectHealth({
    sites: async () => pages,
    performance: async () => ({ routes: 8, failures: 1, ciFailed: true, measuredAt: now }),
    queues: async () => ({ waiting: 7, overdue: 3, stuck: 1, reports: 2, running: 2, failed: 1 }),
  })
  expect(health.codes).toHaveLength(12)
  expect(health.alerts.join(' ')).toContain('sealrescue.info')
})
it('announces an incident once, omits links, and confirms recovery once', async () => {
  const { ledger, transport } = harness()
  const pages = sites()
  Object.assign(pages[0], { broken: 1, examples: ['/ru/not-for-telegram'] })
  const bad = await collectHealth({ ...good, sites: async () => pages })
  const stable = await collectHealth(good)
  expect(await notifyOwner(stable, ledger, env, transport)).toBe('unchanged')
  expect(transport).not.toHaveBeenCalled()
  expect(await notifyOwner(bad, ledger, env, transport)).toBe('sent')
  expect(transport).toHaveBeenCalledTimes(2)
  expect(transport.mock.calls[1][1]?.body).not.toContain('not-for-telegram')
  expect(await notifyOwner(bad, ledger, env, transport)).toBe('unchanged')
  expect(await notifyOwner(stable, ledger, env, transport)).toBe('sent')
  expect(transport.mock.calls[3][1]?.body).toContain('снова проходят')
  expect(await notifyOwner(stable, ledger, env, transport)).toBe('unchanged')
  expect(transport).toHaveBeenCalledTimes(4)
})
it('refuses non-private chats and never retries ambiguous delivery', async () => {
  const { ledger, transport } = harness()
  const health = await collectHealth({ ...good, queues: down })
  transport.mockResolvedValueOnce(ok({ ...chat, type: 'group' }))
  await expect(notifyOwner(health, ledger, env, transport)).rejects.toThrow()
  expect(await ledger.read()).toBeNull()
  transport.mockResolvedValueOnce(ok(chat)).mockRejectedValueOnce(Error('timeout'))
  await expect(notifyOwner(health, ledger, env, transport)).rejects.toThrow()
  expect((await ledger.read())?.status).toBe('pending')
  await expect(notifyOwner(health, ledger, env, transport)).rejects.toThrow(/review/)
  expect(transport).toHaveBeenCalledTimes(3)
})
it.skipIf(process.platform !== 'linux')(
  'persists intent under an exclusive lock in a private directory',
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'sealife-monitor-'))
    try {
      const delivery: Delivery = { at: now, status: 'pending', codes: ['links'] }
      await withLedger(root, async (ledger) => {
        expect(await ledger.read()).toBeNull()
        await ledger.set(delivery)
        await expect(withLedger(root, async () => 1)).rejects.toMatchObject({ code: 'EEXIST' })
      })
      expect(await withLedger(root, (ledger) => ledger.read())).toEqual(delivery)
      await chmod(root, 0o755)
      await expect(withLedger(root, async () => 1)).rejects.toThrow()
    } finally {
      await chmod(root, 0o700)
      if ((await readdir(root)).includes('last.json')) await unlink(join(root, 'last.json'))
      await rmdir(root)
    }
  },
)

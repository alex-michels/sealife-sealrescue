import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PayloadRequest } from 'payload'
import { leaderboardRead, leaderboardStart, leaderboardSubmit } from '@/endpoints/leaderboard'

const slug = 'seal-the-hunter'
const payload = { find: vi.fn(), count: vi.fn(), update: vi.fn(), delete: vi.fn() }
const timestamp = '2027-01-05T00:00:00.000Z'
const row = (id: number, score: number) => ({
  id,
  score,
  createdAt: timestamp,
  alias: 'Seal ' + id,
  nameParts: { noun: 2 },
  suffix: id,
  playerKey: 'key-' + id,
})
const mine = row(80, 60)
const tied = row(79, 60)
const target = { alias: tied.alias, parts: tied.nameParts, suffix: 79, score: 60, rank: 79 }
const page = (docs: ReturnType<typeof row>[], totalDocs = docs.length) => ({
  docs,
  totalDocs,
  hasNextPage: docs.length < totalDocs,
})

function request(path: string, init?: RequestInit) {
  return Object.assign(new Request('http://localhost/api/leaderboard' + path, init), {
    payload,
  }) as unknown as PayloadRequest
}

async function ticket() {
  const res = await leaderboardStart.handler(request('/start?game=' + slug))
  const cookie = res.headers.get('set-cookie')!.split(';')[0]
  return {
    cookie,
    ...((await res.json()) as {
      token: string
      seed: number
      season: string
      parts: { noun: number }
    }),
  }
}

async function read(cookie = '', pageNum = 1, game = slug) {
  const res = await leaderboardRead.handler(
    request(`?game=${game}&page=${pageNum}&limit=2`, { headers: { cookie } }),
  )
  expect(res.status).toBe(200)
  return res.json()
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2027-01-06T12:00:00.000Z'))
  vi.resetAllMocks()
  payload.find.mockResolvedValueOnce({ docs: [{ id: 17 }] })
})
afterEach(() => vi.useRealTimers())

describe('SH-17 · weekly rival', () => {
  it('finds rank 79 for rank 80 within a tie, using one bounded lookup beyond the page', async () => {
    const { cookie, season } = await ticket()
    payload.find
      .mockResolvedValueOnce(page([row(1, 150), row(2, 130)], 200))
      .mockResolvedValueOnce({ docs: [mine] })
      .mockResolvedValueOnce({ docs: [tied] })
    payload.count.mockResolvedValueOnce({ totalDocs: 79 })
    const board = await read(cookie)
    expect(board.rank).toBe(80)
    expect(board.rival).toEqual(target)
    expect(JSON.stringify(board)).not.toContain('playerKey')
    expect(payload.find).toHaveBeenLastCalledWith(
      expect.objectContaining({
        collection: 'game-scores',
        limit: 1,
        pagination: false,
        depth: 0,
        sort: ['score', '-createdAt', '-id'],
        where: {
          game: { equals: 17 },
          season: { equals: season },
          playerKey: { not_equals: mine.playerKey },
          or: [
            { score: { greater_than: 60 } },
            { score: { equals: 60 }, createdAt: { less_than: timestamp } },
            { score: { equals: 60 }, createdAt: { equals: timestamp }, id: { less_than: 80 } },
          ],
        },
      }),
    )
    expect(payload.count).toHaveBeenCalledOnce()
  })

  it('returns the same rival on later pages without adding personal rank fields', async () => {
    const { cookie } = await ticket()
    payload.find
      .mockResolvedValueOnce(page([row(81, 60), row(82, 50)], 200))
      .mockResolvedValueOnce({ docs: [mine] })
      .mockResolvedValueOnce({ docs: [tied] })
    payload.count.mockResolvedValueOnce({ totalDocs: 78 })
    const board = await read(cookie, 41)
    expect(board.rival).toEqual(target)
    expect(board).not.toHaveProperty('rank')
  })

  it('targets the last row for newcomers, even hundreds of rows beyond page one', async () => {
    payload.find
      .mockResolvedValueOnce(page([row(1, 150), row(2, 130)], 617))
      .mockResolvedValueOnce({ docs: [row(617, 0)] })
    const board = await read()
    expect(board.rival).toMatchObject({ rank: 617, score: 0 })
    expect(payload.find).toHaveBeenCalledTimes(3)
    expect(payload.count).not.toHaveBeenCalled()
  })

  it('uses the saved best after a lower submission and reuses an on-page rival', async () => {
    const { token, seed, parts } = await ticket()
    vi.setSystemTime(Date.now() + 60_000)
    payload.find
      .mockResolvedValueOnce({ docs: [{ ...mine, nameParts: parts }] })
      .mockResolvedValueOnce(page([tied, mine, row(81, 60), row(82, 50)]))
    payload.count.mockResolvedValueOnce({ totalDocs: 1 })
    const res = await leaderboardSubmit.handler(
      request('', {
        method: 'POST',
        body: JSON.stringify({ token, seed, game: slug, score: 10, durationMs: 60_000 }),
      }),
    )
    expect(res.status).toBe(200)
    const result = await res.json()
    expect(result).toMatchObject({ score: 60, submitted: 10, improved: false, rank: 2 })
    expect(result.rival).toEqual({ ...target, rank: 1 })
    expect(payload.find).toHaveBeenCalledTimes(3)
    expect(payload.update).not.toHaveBeenCalled()
  })

  it('never sends the leader a tied player behind them', async () => {
    const { cookie } = await ticket()
    payload.find
      .mockResolvedValueOnce(page([mine, row(81, 60)]))
      .mockResolvedValueOnce({ docs: [mine] })
    payload.count.mockResolvedValueOnce({ totalDocs: 0 })
    expect((await read(cookie)).rival).toBeNull()
  })

  it.each([[], [row(1, 188)]].map((docs) => ({ docs })))(
    'has no attainable target on an empty or capped board ($docs)',
    async ({ docs }) => {
      payload.find.mockResolvedValueOnce(page(docs))
      expect((await read()).rival).toBeNull()
      expect(payload.find).toHaveBeenCalledTimes(2)
    },
  )

  it('leaves other games unchanged', async () => {
    payload.find.mockResolvedValueOnce(page([row(1, 150)], 100))
    expect(await read('', 1, 'seal-run')).not.toHaveProperty('rival')
    expect(payload.find).toHaveBeenCalledTimes(2)
  })
})

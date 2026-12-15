import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getConsent,
  hasReactionConsent,
  REACTION_CONSENT_COOKIE,
  REACTION_MAX_AGE,
  setConsent,
} from '@/app/(frontend)/_components/consent/consent'
import {
  MEMORY_KEY,
  readReactionMemory,
  rememberReaction,
  setReactionMemoryEnabled,
} from '@/app/(frontend)/_components/consent/reactionMemory'
import { reactionKey } from '@/content/reactions'

function browser() {
  const cookies = new Map<string, string>()
  const data = new Map<string, string>()
  const storage = {
    getItem: vi.fn((key: string) => data.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      data.set(key, value)
    }),
    removeItem: vi.fn((key: string) => {
      data.delete(key)
    }),
  }
  const access = vi.fn(() => storage)
  const write = vi.fn((raw: string) => {
    const [key, value] = raw.split(';')[0].split('=')
    cookies.set(key, value)
  })
  vi.stubGlobal('document', {
    get cookie() {
      return [...cookies].map(([key, value]) => `${key}=${value}`).join('; ')
    },
    set cookie(raw: string) {
      write(raw)
    },
  })
  vi.stubGlobal('window', {
    location: { protocol: 'https:' },
    dispatchEvent: vi.fn(),
    get localStorage() {
      return access()
    },
  })
  return { cookies, data, access, storage, write }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('M1-T12 · optional local reaction marks', () => {
  it('is off during server rendering', () => {
    expect(readReactionMemory()).toEqual({ enabled: false, blocked: false, entries: [] })
  })

  it('never obtains storage before opt-in, even on analytics consent or first rejection', () => {
    const { access, cookies } = browser()
    setConsent('granted')
    for (const raw of ['', 'denied.v1', 'granted.v0', 'granted.v1.extra', '%ZZ']) {
      cookies.set(REACTION_CONSENT_COOKIE, raw)
      expect(readReactionMemory().enabled).toBe(false)
      rememberReaction(1, '😂')
    }
    setReactionMemoryEnabled(false)
    expect(access).not.toHaveBeenCalled()
    expect(cookies.get(REACTION_CONSENT_COOKIE)).toBe('denied.v1')
    expect(getConsent()).toBe('granted')
  })

  it('records only the device UI marks, independently of analytics and locale', () => {
    const { data, write, storage } = browser()
    vi.useFakeTimers()
    setReactionMemoryEnabled(true)
    expect(write).toHaveBeenCalledWith(
      'sl-reaction-consent=granted.v1; Path=/; Max-Age=2592000; SameSite=Lax; Secure',
    )
    expect(getConsent()).toBeNull()
    expect(data.size).toBe(0)
    rememberReaction(12, '❤️')
    rememberReaction(12, '❤️')
    rememberReaction(12, '🦭')
    rememberReaction(13, '😂')
    expect(storage.setItem).toHaveBeenCalledTimes(3)
    const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000
    const entries = [
      { key: reactionKey(12), emoji: '❤️', expiresAt },
      { key: reactionKey(12), emoji: '🦭', expiresAt },
      { key: reactionKey(13), emoji: '😂', expiresAt },
    ]
    expect(JSON.parse(data.get(MEMORY_KEY)!)).toEqual({ version: 1, entries })
    setConsent('denied')
    expect(readReactionMemory().entries).toEqual(entries)
    vi.advanceTimersByTime(REACTION_MAX_AGE * 1000)
    expect(readReactionMemory().entries).toEqual([])
    expect(data.has(MEMORY_KEY)).toBe(false)
  })

  it('removes just this feature on withdrawal and ignores late responses', () => {
    const { data, access } = browser()
    data.set('unrelated', 'kept')
    setReactionMemoryEnabled(true)
    rememberReaction(5, '😭')
    setReactionMemoryEnabled(false)
    expect(data).toEqual(new Map([['unrelated', 'kept']]))
    access.mockClear()
    rememberReaction(5, '😂')
    expect(readReactionMemory().entries).toEqual([])
    expect(access).not.toHaveBeenCalled()
  })

  it('a change in another tab stops reads and the next opt-in cannot revive stale marks', () => {
    const { access, cookies } = browser()
    setReactionMemoryEnabled(true)
    rememberReaction(11, '😭')
    cookies.clear()
    access.mockClear()
    expect(readReactionMemory().entries).toEqual([])
    expect(access).not.toHaveBeenCalled()
    setReactionMemoryEnabled(true)
    expect(readReactionMemory().entries).toEqual([])
  })

  it('bounds the array and refuses corrupt, overlong and old-format storage', () => {
    const { data } = browser()
    setReactionMemoryEnabled(true)
    for (let id = 1; id <= 102; id++) rememberReaction(id, '🦭')
    const entries = readReactionMemory().entries
    expect(entries).toHaveLength(100)
    expect(entries[0].key).toBe(reactionKey(3))
    for (const raw of ['{', 'null', ' '.repeat(20_000), JSON.stringify({ version: 0, entries })]) {
      data.set(MEMORY_KEY, raw)
      expect(readReactionMemory().entries).toEqual([])
    }
    const valid = entries[0]
    data.set(
      MEMORY_KEY,
      JSON.stringify({
        version: 1,
        entries: [
          null,
          1,
          { ...valid, emoji: 'invalid' },
          { ...valid, key: 'other' },
          { ...valid, expiresAt: Number.MAX_SAFE_INTEGER },
          { ...valid, expiresAt: 0 },
          { ...valid, extra: 'unexpected' },
        ],
      }),
    )
    expect(readReactionMemory().entries).toEqual([valid])
    expect(data.get(MEMORY_KEY)).not.toContain('unexpected')
  })

  it('never enables persistence when the browser ignores or rejects cookies', () => {
    const { access, write } = browser()
    write
      .mockImplementationOnce(() => {})
      .mockImplementationOnce(() => {
        throw new Error('blocked')
      })
    setReactionMemoryEnabled(true)
    setReactionMemoryEnabled(true)
    expect(hasReactionConsent()).toBe(false)
    expect(access).not.toHaveBeenCalled()
  })

  it('respects withdrawal locally even when an existing consent cookie becomes read-only', () => {
    const { access, write } = browser()
    setReactionMemoryEnabled(true)
    write.mockImplementationOnce(() => {})
    setReactionMemoryEnabled(false)
    access.mockClear()
    rememberReaction(4, '🦭')
    expect(readReactionMemory()).toMatchObject({ enabled: false, blocked: true })
    expect(access).not.toHaveBeenCalled()
    setReactionMemoryEnabled(false)
  })

  it('handles restricted storage and a full quota without breaking a successful reaction', () => {
    const { access, storage } = browser()
    access.mockImplementationOnce(() => {
      throw new Error('denied')
    })
    setReactionMemoryEnabled(true)
    expect(hasReactionConsent()).toBe(false)
    setReactionMemoryEnabled(true)
    storage.setItem.mockImplementationOnce(() => {
      throw new Error('full')
    })
    expect(() => rememberReaction(10, '😂')).not.toThrow()
    expect(readReactionMemory().entries).toEqual([])
    access.mockImplementationOnce(() => {
      throw new Error('denied')
    })
    expect(readReactionMemory()).toMatchObject({ blocked: true, entries: [] })
    access.mockImplementationOnce(() => {
      throw new Error('denied')
    })
    setReactionMemoryEnabled(false)
    expect(hasReactionConsent()).toBe(false)
  })
})

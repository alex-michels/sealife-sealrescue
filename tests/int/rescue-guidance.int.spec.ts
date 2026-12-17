import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import config from '@/payload.config'
import type { Role } from '@/access/roles'
import type { Locale } from '@/i18n/config'
import { defaultGuidance } from '@/rescue/guidance'
import { readGuidance } from '@/rescue/readGuidance'

let payload: Payload
const slug = 'rescue-guidance'
const user = (role: Role) => ({
  id: 1,
  email: `${role}@test.local`,
  collection: 'users' as const,
  role,
})
const admin = user('admin')
const editor = user('editor')

function read(locale: Locale, actor?: ReturnType<typeof user>) {
  return payload.findGlobal({
    slug,
    locale,
    user: actor,
    fallbackLocale: false,
    overrideAccess: false,
    depth: 0,
  })
}

beforeAll(async () => {
  payload = await getPayload({ config })
}, 120_000)

afterAll(async () => {
  await payload?.db.destroy?.()
}, 120_000)

describe('M2-T01 / M2-T15 — rescue-guidance', () => {
  it.each(['translator', 'viewer', 'agent', undefined] as const)(
    'rejects updates by %s',
    async (role) => {
      await expect(
        payload.updateGlobal({
          slug,
          locale: 'en',
          user: role && user(role),
          overrideAccess: false,
          data: { rescueNormal: 'forbidden' },
        }),
      ).rejects.toMatchObject({ name: 'Forbidden' })
    },
  )

  it('prepares local defaults for editors, isolates saves and exposes safe public text', async () => {
    const snapshot = async (locale: Locale) => {
      const current = await read(locale)
      const keys = Object.keys(defaultGuidance(locale)) as (keyof ReturnType<
        typeof defaultGuidance
      >)[]
      return Object.fromEntries(keys.map((key) => [key, current[key] ?? null]))
    }
    const en = await snapshot('en')
    const ru = await snapshot('ru')
    const empty = Object.fromEntries(Object.keys(en).map((key) => [key, null]))
    try {
      for (const locale of ['en', 'ru'] as const) {
        await payload.updateGlobal({
          slug,
          locale,
          data: empty,
          user: admin,
          overrideAccess: false,
        })
        expect(await read(locale, editor)).toMatchObject(defaultGuidance(locale))
        expect((await read(locale)).rescueNormal).toBeFalsy()
      }

      const english = {
        ...defaultGuidance('en'),
        rescueNormal: 'English lead',
        injuryQuestion: 'English scenario',
      }
      await payload.updateGlobal({
        slug,
        locale: 'en',
        data: english,
        user: editor,
        overrideAccess: false,
      })
      expect((await readGuidance('ru')).field('rescueNormal')).toBe(
        defaultGuidance('ru').rescueNormal,
      )
      expect((await readGuidance('ru')).quest.steps[3].question).toBe(
        defaultGuidance('ru').injuryQuestion,
      )

      await payload.updateGlobal({
        slug,
        locale: 'ru',
        user: admin,
        overrideAccess: false,
        data: { rescueNormal: 'Русский текст', injuryQuestion: 'Незавершённый перевод' },
      })
      expect((await read('ru', editor)).injuryQuestion).toBe('Незавершённый перевод')
      expect((await readGuidance('ru')).quest.steps[3].question).toBe(
        defaultGuidance('ru').injuryQuestion,
      )
      expect((await readGuidance('ru')).field('rescueNormal')).toBe('Русский текст')
      expect(await read('en')).toMatchObject(english)
      expect((await readGuidance('en')).quest.steps[3].question).toBe('English scenario')
    } finally {
      await payload.updateGlobal({
        slug,
        locale: 'ru',
        user: admin,
        data: ru,
        overrideAccess: false,
      })
      await payload.updateGlobal({
        slug,
        locale: 'en',
        user: admin,
        data: en,
        overrideAccess: false,
      })
    }
  }, 60_000)
})

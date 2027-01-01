// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { createLocalReq, getPayload } from 'payload'
import { expect, it } from 'vitest'
import config from '@/payload.config'
import { listTranslations, readTranslation } from '@/admin/translationReader'

it('M1-T08 · staff-only draft, review, publication, revision and localized attribution', async () => {
  const payload = await getPayload({ config })
  const slug = 'translate-' + randomUUID()
  const staff = async (role: 'editor' | 'translator' | 'agent') => {
    const user = await payload.create({
      collection: 'users',
      data: { email: slug + role + '@test.local', password: randomUUID(), role },
    })
    return { user: { ...user, collection: 'users' as const }, depth: 0, overrideAccess: false }
  }
  try {
    const editor = await staff('editor')
    const translator = await staff('translator')
    const agent = await staff('agent')
    const req = await createLocalReq({ user: translator.user }, payload)
    const draft = { collection: 'games', draft: true, locale: 'en' } as const
    const game = await payload.create({
      ...draft,
      ...editor,
      data: { title: 'Play', slug, how: 'Tap', _status: 'draft' },
    })
    const base = { ...draft, id: game.id }
    const ru = { ...base, locale: 'ru' } as const
    expect(game.translationStatus).toBe('missing')
    const attempt = await payload.update({
      ...ru,
      ...translator,
      data: {
        title: 'Игра',
        approveTranslation: true,
        translationStatus: 'current',
        translationReview: { reviewedBy: editor.user.id },
        _status: 'published',
        provenance: { humanReviewed: true, aiTranslated: true },
      },
    })
    expect(attempt._status).toBe('draft')
    expect(attempt.translationStatus).toBe('review')
    expect(attempt.provenance?.humanReviewed).toBeFalsy()
    await expect(
      payload.update({ ...ru, ...editor, data: { approveTranslation: true, _status: 'draft' } }),
    ).rejects.toThrow()
    await payload.update({ ...ru, ...translator, data: { how: 'Нажмите', _status: 'draft' } })
    await expect(
      payload.update({ ...ru, ...editor, draft: false, data: { _status: 'published' } }),
    ).rejects.toThrow()
    await expect(
      payload.update({ ...base, ...editor, draft: false, data: { _status: 'published' } }),
    ).rejects.toThrow()
    const reviewed = await payload.update({
      ...ru,
      ...editor,
      data: { approveTranslation: true, _status: 'draft' },
    })
    expect(reviewed.translationStatus).toBe('current')
    expect(reviewed.translationReview).toMatchObject({
      reviewedBy: editor.user.id,
      sourceHash: expect.stringMatching(/^[0-9a-f]{64}$/),
    })
    expect(reviewed.provenance).toMatchObject({
      aiTranslated: true,
      humanReviewed: true,
      reviewedBy: editor.user.id,
    })
    expect(
      (await listTranslations(req, 'games', 1, 'current')).docs.some((x) => x.id === game.id),
    ).toBe(true)
    await payload.update({ ...ru, ...editor, draft: false, data: { _status: 'published' } })
    const visible = await payload.findByID({ ...ru, draft: false, overrideAccess: false, depth: 1 })
    expect(visible.title).toBe('Игра')
    expect(visible.translationReview).toBeUndefined()
    expect(visible.translationStatus).toBeUndefined()
    expect(visible.provenance?.reviewedBy).toBeUndefined()
    const revision = await payload.update({
      ...base,
      ...editor,
      data: { how: 'Click', _status: 'draft' },
    })
    expect(revision.translationStatus).toBe('stale')
    expect((await readTranslation(req, 'games', game.id, 'en'))?.comparison.status).toBe('stale')
    const changed = await payload.update({
      ...ru,
      ...agent,
      draft: false,
      data: { how: 'Щёлкните', _status: 'published', approveTranslation: true },
    })
    expect(changed._status).toBe('draft')
    expect(changed.provenance?.humanReviewed).toBeFalsy()
    expect((await readTranslation(req, 'games', game.id, 'en'))?.comparison.status).toBe('review')
    expect((await payload.findByID({ ...ru, draft: false, overrideAccess: false })).how).toBe(
      'Нажмите',
    )

    await payload.update({
      ...ru,
      ...translator,
      draft: false,
      data: { how: 'Коснитесь', _status: 'published' },
    })
    expect((await payload.findByID({ ...ru, draft: false, overrideAccess: false })).how).toBe(
      'Нажмите',
    )
    expect((await payload.findByID({ ...ru, ...editor, draft: true })).how).toBe('Коснитесь')
    const sp = await payload.create({
      collection: 'species',
      locale: 'en',
      draft: true,
      data: { name: 'Example', latin: 'Example', slug, _status: 'draft' },
    })
    const quiz = await payload.create({
      collection: 'quizzes',
      locale: 'en',
      draft: true,
      data: { title: 'Example quiz', slug, _status: 'draft' },
    })
    const center = await payload.create({
      collection: 'rescue-centers',
      locale: 'en',
      draft: true,
      data: {
        name: 'Test',
        country: 'GB',
        slug,
        phone: '123',
        serviceArea: 'North',
        _status: 'draft',
      },
    })
    expect([sp, quiz, center].map((x) => x.translationStatus)).toEqual([
      'missing',
      'missing',
      'missing',
    ])
    const localized = await payload.update({
      collection: 'rescue-centers',
      id: center.id,
      locale: 'ru',
      draft: true,
      ...editor,
      data: { serviceArea: 'Север', approveTranslation: true, _status: 'draft' },
    })
    expect(localized.translationStatus).toBe('current')
    const contact = await payload.update({
      collection: 'rescue-centers',
      id: center.id,
      locale: 'en',
      draft: true,
      ...editor,
      data: { phone: '321', _status: 'draft' },
    })
    expect(contact.translationStatus).toBe('current')
    expect(contact.translationReview).toEqual(localized.translationReview)
    await expect(
      payload.update({
        collection: 'rescue-centers',
        id: center.id,
        locale: 'ru',
        draft: true,
        ...translator,
        data: { phone: '000' },
      }),
    ).rejects.toThrow()
  } finally {
    for (const collection of ['games', 'species', 'quizzes', 'rescue-centers'] as const)
      await payload.delete({ collection, where: { slug: { equals: slug } } })
    await payload.delete({ collection: 'users', where: { email: { like: slug } } })
    await payload.db.destroy?.()
  }
}, 150_000)

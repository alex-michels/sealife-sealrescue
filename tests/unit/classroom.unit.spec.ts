import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { availableSales, readClassroom } from '@/telegram/classroom'
import { price, readLaunch } from '@/telegram/config'
import { evidence } from '@/telegram/coast'
import { review } from '../fixtures/telegram'
import lesson from '../../classroom/lesson.json'

it('M4-T02 · eight bilingual tasks match the same verified sources and choices', () => {
  expect(lesson.cards).toHaveLength(8)
  expect(lesson.cards.map((card) => card.source)).toEqual(Object.keys(evidence))
  expect(lesson.guide.steps.reduce((sum, step) => sum + step.minutes, 0)).toBe(24)
  for (const card of lesson.cards) {
    expect(card.options).toHaveLength(3)
    expect(card.options[card.answer]).toBeDefined()
    for (const pair of [card.detail, card.title, card.activity, card.question, ...card.options]) {
      expect(pair.ru).toMatch(/[А-Яа-яЁё]/)
      expect(pair.en).toMatch(/[a-z]/)
    }
  }
})

it('M4-T02 · only a complete, individually reviewed edition can be purchased', async () => {
  expect(await readClassroom(undefined)).toBeUndefined()
  await expect(readClassroom('relative')).rejects.toThrow()
  await expect(readClassroom(process.cwd())).rejects.toThrow()
  const folder = await mkdtemp(join(tmpdir(), 'sealife-teacher-test-'))
  try {
    await expect(readClassroom(folder)).rejects.toThrow()
    const sample = '%PDF-1.6\n' + 'demo'.repeat(40) + '\n%%EOF\n'
    const text = 'https://sealife.info example\n'.repeat(12)
    for (const lang of ['en', 'ru']) {
      const prefix = join(folder, 'SeaLife-field-notes-' + lang)
      await writeFile(prefix + '.pdf', sample)
      await writeFile(prefix + '.txt', text)
    }
    const kit = await readClassroom(folder)
    expect(kit?.files.ru.map((file) => file.blob.type)).toEqual([
      'application/pdf',
      'text/plain;charset=utf-8',
    ])
    const classroom = {
      stars: 26,
      filesReviewed: true,
      rightsReviewed: true,
      revision: kit?.revision,
    }
    const sales = { ...review.sales, questStars: undefined, classroom }
    const enable = (data: unknown) =>
      readLaunch(JSON.stringify({ ...review, sales: data }), review.legalRevision, '2027-01-21')
    const launch = enable(sales)!
    expect(price(launch, 'classroom')).toBe(26)
    expect(availableSales(launch, kit)).toEqual(launch)
    expect(availableSales(launch, undefined)?.sales).toBeUndefined()
    expect(availableSales(review, kit)?.sales?.questStars).toBe(38)
    expect(enable({ ...sales, classroom: { ...classroom, filesReviewed: false } })).toBeNull()
    await writeFile(join(folder, 'SeaLife-field-notes-ru.txt'), text + 'changed')
    const next = await readClassroom(folder)
    expect(next?.revision).not.toBe(kit?.revision)
    expect(availableSales(launch, next)?.sales).toBeUndefined()
    await writeFile(join(folder, 'SeaLife-field-notes-en.pdf'), 'fake'.repeat(40))
    await expect(readClassroom(folder)).rejects.toThrow('Incomplete')
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
})

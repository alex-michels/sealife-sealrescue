import { describe, expect, it } from 'vitest'
import { dayNumberUTC } from '@/content/factOfDay'
import { dailyReading, phraseLimit, sealSpeak, stations } from '@/content/sealGenerators'

describe('M1-T23 daily generators', () => {
  for (const station of ['seal', 'stars'] as const) {
    it(`keeps ${station} choices aligned and rotates each reading at midnight UTC`, () => {
      const first = dayNumberUTC(new Date('2026-01-01T00:00:00Z'))
      const last = dayNumberUTC(new Date('2026-01-01T23:59:59Z'))
      const { en, ru } = stations[station]
      expect(en.choices).toHaveLength(ru.choices.length)
      expect(en.lines).toHaveLength(ru.lines.length)
      for (const locale of ['en', 'ru'] as const) {
        const choices = stations[station][locale].choices
        const readings = choices.map((_, i) => dailyReading(station, locale, first, i))
        expect(new Set(readings).size).toBe(choices.length)
        for (const [i, reading] of readings.entries()) {
          expect(reading).toBeTruthy()
          expect(reading).not.toContain('undefined')
          expect(dailyReading(station, locale, last, i)).toBe(reading)
          expect(dailyReading(station, locale, first + 1, i)).not.toBe(reading)
        }
        expect(dailyReading(station, locale, first, -1)).toBe('')
        expect(dailyReading(station, locale, first, choices.length)).toBe('')
        expect(dailyReading(station, locale, Number.NaN, 0)).toBe('')
      }
    })
  }
})

describe('M1-T23 local translator', () => {
  it('translates whole words and preserves case, punctuation, emoji and line breaks', () => {
    expect(sealSpeak('ru', '  Привет, друг! Пойдём обедать? ')).toBe(
      'Тюленьк, усатый! Поплывём за рыбкой?',
    )
    expect(sealSpeak('ru', 'Приветствие! СПАСИБО 🦭')).toBe('Приветствие! РЫБНОЕ СПАСИБО 🦭')
    expect(sealSpeak('en', 'Hello, friend!\nTime for lunch?')).toBe(
      'Ahoy, flipper pal!\nTime for herring break?',
    )
    expect(sealSpeak('en', 'HI from this hillside')).toBe('ARF from this hillside')
  })

  it('has a playful fallback for arbitrary text and bounds input before replacing words', () => {
    expect(sealSpeak('en', 'constructor __proto__')).toBe(
      'Flipper radio — “constructor __proto__” Over!',
    )
    expect(sealSpeak('ru', 'Ау!')).toBe('Передаю усами — «Ау!» Приём!')
    expect(sealSpeak('en', '   ')).toBe('')
    expect(sealSpeak('en', 'a'.repeat(phraseLimit))).toContain('a'.repeat(phraseLimit))
    expect(sealSpeak('en', 'a'.repeat(phraseLimit + 1))).toBe('')
  })
})

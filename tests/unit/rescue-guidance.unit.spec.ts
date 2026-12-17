import { describe, expect, it, vi } from 'vitest'
import { t } from '@/i18n/ui'
import { locales } from '@/i18n/config'
import { defaultGuidance, guidanceForEditor, resolveGuidance } from '@/rescue/guidance'
import { readGuidance } from '@/rescue/readGuidance'

const findGlobal = vi.hoisted(() => vi.fn())
vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: async () => ({ findGlobal }) }))

describe.each(locales)('rescue-guidance (%s)', (locale) => {
  const defaults = defaultGuidance(locale)
  const builtin = resolveGuidance(locale)

  it('uses the requested language for all fields on a new installation', () => {
    expect(guidanceForEditor(locale, {})).toEqual(defaults)
    expect(Object.values(defaults).every((value) => value.trim().length > 0)).toBe(true)
    expect(builtin.field('rescueStep1')).toBe(t(locale, 'rescueStep1'))
    expect(builtin.quest.steps).toHaveLength(5)
    expect(builtin.quest.steps.map(({ options }) => options.map(({ ok }) => ok))).toEqual([
      [false, true],
      [false, true],
      [false, true],
      [false, true],
      [false, true],
    ])
    expect(builtin.quest.steps[1].question).toBe(defaults.pupQuestion)
    expect(builtin.quest.steps[3].options[1].label).toBe(defaults.injuryRightAnswer)
  })

  it('applies complete scenarios and trims overrides without removing empty safety fields', () => {
    const copy = {
      ...defaults,
      rescueNormal: '  intro  ',
      rescueStep1: ' ',
      rescueNever2: null,
      rescueCta: 'directory',
      pupQuestion: 'question',
      pupRightAnswer: 'correct',
      pupWrongAnswer: 'incorrect',
      pupWrongFeedback: 'explanation',
      questSummary: 'summary',
    }
    const { field, quest } = resolveGuidance(locale, copy)
    expect(field('rescueNormal')).toBe('intro')
    expect(field('rescueStep1')).toBe(defaults.rescueStep1)
    expect(field('rescueNever2')).toBe(defaults.rescueNever2)
    expect(quest.directory).toBe(field('rescueCta'))
    expect(quest.summary).toBe('summary')
    expect(quest.steps[1]).toEqual({
      question: 'question',
      options: [
        { ok: false, label: 'incorrect', feedback: 'explanation' },
        { ok: true, label: 'correct', feedback: defaults.pupRightFeedback },
      ],
    })
  })

  it('falls back as a whole for partial and ambiguous steps, preserving the editor’s work', () => {
    const copy = {
      ...defaults,
      pupQuestion: 'in progress',
      pupWrongFeedback: '   ',
      restRightAnswer: 'same label',
      restWrongAnswer: ' SAME  LABEL ',
      waitingQuestion: 'complete',
    }
    const { quest } = resolveGuidance(locale, copy)
    expect(quest.steps[1]).toEqual(builtin.quest.steps[1])
    expect(quest.steps[2]).toEqual(builtin.quest.steps[2])
    expect(quest.steps[4].question).toBe('complete')
    expect(guidanceForEditor(locale, copy)).toEqual(copy)
  })

  it('reads with public access and no locale substitution, and survives a CMS outage', async () => {
    findGlobal
      .mockResolvedValueOnce({ rescueNormal: 'custom' })
      .mockRejectedValueOnce(new Error('offline'))
    expect((await readGuidance(locale)).field('rescueNormal')).toBe('custom')
    expect(findGlobal).toHaveBeenLastCalledWith({
      slug: 'rescue-guidance',
      depth: 0,
      locale,
      fallbackLocale: false,
      overrideAccess: false,
    })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const fallback = await readGuidance(locale)
      expect(fallback.field('rescueNormal')).toBe(defaults.rescueNormal)
      expect(fallback.quest).toEqual(builtin.quest)
      expect(warn).toHaveBeenCalledOnce()
    } finally {
      warn.mockRestore()
    }
  })
})

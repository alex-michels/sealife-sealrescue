'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import type { Locale } from '@/i18n/config'
import type { QuestCopy } from '@/rescue/guidance'
import { buttonClasses } from '../ui/Button'

export function RescueQuest({ locale, quest }: { locale: Locale; quest: QuestCopy }) {
  const { steps } = quest
  const [step, setStep] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)

  const heading = useRef<HTMLHeadingElement>(null)
  const lastStep = useRef(step)

  useEffect(() => {
    if (lastStep.current !== step) heading.current?.focus()
    lastStep.current = step
  }, [step])

  if (step >= steps.length) {
    return (
      <div className="mt-2 rounded-card border border-border bg-surface p-6">
        <h2 ref={heading} tabIndex={-1} className="text-2xl">
          {quest.result}
        </h2>
        <p className="mt-2 text-muted">{quest.summary}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href={`/${locale}/rescue-centers`} className={buttonClasses('critical', 'md')}>
            {quest.directory}
          </Link>
          <button
            type="button"
            onClick={() => {
              setStep(0)
              setPicked(null)
            }}
            className={buttonClasses('ghost', 'md')}
          >
            {quest.restart}
          </button>
        </div>
      </div>
    )
  }

  const current = steps[step]
  return (
    <div className="mt-2 rounded-card border border-border bg-surface p-6">
      <p className="font-mono text-xs text-muted">
        {step + 1} / {steps.length}
      </p>
      <h2 ref={heading} tabIndex={-1} className="mt-1 text-2xl">
        {current.question}
      </h2>
      <div className="mt-4 flex flex-col gap-2">
        {current.options.map((opt, i) => (
          <button
            key={i}
            type="button"
            onClick={() => setPicked(i)}
            aria-pressed={picked === i}
            className={buttonClasses(
              picked === i ? (opt.ok ? 'primary' : 'critical') : 'ghost',
              'md',
              'justify-start text-left',
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>
      {picked !== null && (
        <div className="mt-4">
          <p role="status" className="text-muted">
            {current.options[picked].feedback}
          </p>
          <button
            type="button"
            onClick={() => {
              setStep((s) => s + 1)
              setPicked(null)
            }}
            className={buttonClasses('primary', 'md', 'mt-3')}
          >
            {step + 1 < steps.length ? quest.next : quest.showResult}
          </button>
        </div>
      )}
    </div>
  )
}

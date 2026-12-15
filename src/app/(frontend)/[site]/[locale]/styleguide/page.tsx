import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { isLocale, type Locale } from '@/i18n/config'
import { isSite, sites } from '@/site/config'
import { canViewStyleguide } from './access'
import { Button } from '@/app/(frontend)/_components/ui/Button'
import { Card } from '@/app/(frontend)/_components/ui/Card'
import { WhiskerDivider } from '@/app/(frontend)/_components/ui/WhiskerDivider'
import { StatusDot, type CenterStatus } from '@/app/(frontend)/_components/ui/StatusDot'
import { VerificationStamp } from '@/app/(frontend)/_components/ui/VerificationStamp'

// Внутренняя страница-референс дизайн-системы — не индексируем.
export const metadata: Metadata = { title: 'Styleguide', robots: { index: false, follow: false } }

const copy = {
  en: {
    title: 'Design system',
    description: 'Tokens and primitives',
    palette: 'Palette',
    typography: 'Type scale',
    heading: 'Heading',
    subheading: 'Subheading',
    large: 'Large text',
    sample: 'Body text — seals, haul-outs and pinnipeds',
    checked: 'Checked',
    agent: 'agent',
    buttons: 'Buttons',
    advice: 'What to do',
    disabled: 'Disabled',
    divider: 'Whisker divider',
    status: 'Center status indicators',
    stamp: 'Verification stamp',
    modes: 'Two site modes',
    card: 'Card',
    details: 'The corner radius and heading font depend on the site mode.',
  },
  ru: {
    title: 'Дизайн-система',
    description: 'Токены и примитивы',
    palette: 'Палитра',
    typography: 'Типографическая шкала',
    heading: 'Заголовок',
    subheading: 'Подзаголовок',
    large: 'Крупный текст',
    sample: 'Основной текст — жрун, лежбище, ластоногие',
    checked: 'Проверено',
    agent: 'агент',
    buttons: 'Кнопки',
    advice: 'Что делать',
    disabled: 'Недоступно',
    divider: '«Усатый» разделитель',
    status: 'Индикаторы статуса центров',
    stamp: 'Штамп проверки',
    modes: 'Два режима сайта',
    card: 'Карточка',
    details: 'Радиус скругления и шрифт заголовка зависят от режима сайта.',
  },
}

const palette = [
  ['--fog', '#EDF1F3', 'bg-fog'],
  ['--ink', '#15303A', 'bg-ink'],
  ['--baltic', '#1E5B5B', 'bg-baltic'],
  ['--azure', '#2C6A8F', 'bg-azure'],
  ['--azure-bright', '#3E7FA6', 'bg-azure-bright'],
  ['--azure-soft', '#DDEBF3', 'bg-azure-soft'],
  ['--pebble', '#A99C8C', 'bg-pebble'],
  ['--sandbank', '#E7D9C0', 'bg-sandbank'],
  ['--buoy', '#EE5A36', 'bg-buoy'],
  ['--buoy-dark (CTA)', '#BE3F22', 'bg-buoy-dark'],
] as const

const statuses: CenterStatus[] = ['active', 'needs_check', 'link_broken', 'unconfirmed']

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="py-8">
      <h2 className="mb-4 text-2xl">{title}</h2>
      {children}
    </section>
  )
}

function SiteDemo({ site, locale }: { site: 'sealife' | 'sealrescue'; locale: Locale }) {
  const c = copy[locale]
  return (
    <div data-site={site} className="flex-1 rounded-card border border-border bg-bg p-5">
      <p className="mb-3 font-mono text-xs uppercase tracking-wide text-muted">
        data-site=&quot;{site}&quot;
      </p>
      <Card className="mb-3">
        <h3 className="text-xl">{c.card}</h3>
        <p className="mt-1 text-muted">{c.details}</p>
      </Card>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary">Primary</Button>
        <Button variant="critical">{c.advice}</Button>
        <Button variant="ghost">Ghost</Button>
      </div>
    </div>
  )
}

export default async function StyleguidePage({
  params,
}: {
  params: Promise<{ site: string; locale: string }>
}) {
  const { site, locale } = await params
  const host = (await headers()).get('host')
  if (!isSite(site) || !isLocale(locale) || !canViewStyleguide(host)) notFound()
  const c = copy[locale]

  return (
    <div className="mx-auto max-w-4xl px-5 py-10">
      <h1 className="text-4xl text-primary">{c.title}</h1>
      <p className="mt-2 text-muted">{c.description} — DESIGN_BRIEF v1 (M0-T16…T18).</p>

      <Section title={c.palette}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {palette.map(([name, hex, bg]) => (
            <div key={name} className="overflow-hidden rounded-card border border-border">
              <div className={`${bg} h-16`} />
              <div className="p-3 font-mono text-xs">
                <div>{name}</div>
                <div className="text-muted">{hex}</div>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title={c.typography}>
        <div className="space-y-1">
          <p className="text-5xl">{sites[site].brand[locale]} 5xl</p>
          <p className="text-4xl">{c.heading} 4xl</p>
          <p className="text-3xl">{c.heading} 3xl</p>
          <p className="text-2xl">{c.subheading} 2xl</p>
          <p className="text-xl">{c.large} xl</p>
          <p className="text-base">{c.sample} · base</p>
          <p className="font-mono text-sm text-muted">
            {c.checked} · {c.agent} 12.06 · sm
          </p>
        </div>
      </Section>

      <Section title={c.buttons}>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" size="lg">
            Primary lg
          </Button>
          <Button variant="primary">Primary md</Button>
          <Button variant="primary" size="sm">
            Primary sm
          </Button>
          <Button variant="critical" size="lg">
            {c.advice} →
          </Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="primary" disabled>
            {c.disabled}
          </Button>
        </div>
      </Section>

      <Section title={`${c.divider} (sealife)`}>
        <WhiskerDivider />
      </Section>

      <Section title={`${c.status} (sealrescue)`}>
        <div className="flex flex-wrap gap-5">
          {statuses.map((s) => (
            <StatusDot key={s} status={s} locale={locale} showLabel />
          ))}
        </div>
      </Section>

      <Section title={`${c.stamp} (sealrescue)`}>
        <div className="flex flex-wrap gap-4">
          <VerificationStamp
            locale={locale}
            status="active"
            agentCheckedAt="2026-06-12"
            humanReviewedAt="2026-06-14"
          />
          <VerificationStamp locale={locale} status="needs_check" agentCheckedAt="2026-06-12" />
          <VerificationStamp locale={locale} status="unconfirmed" />
        </div>
      </Section>

      <Section title={`${c.modes} (data-site)`}>
        <div className="flex flex-col gap-4 sm:flex-row">
          <SiteDemo site="sealife" locale={locale} />
          <SiteDemo site="sealrescue" locale={locale} />
        </div>
      </Section>
    </div>
  )
}

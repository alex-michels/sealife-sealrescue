import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { PageShell } from '@/app/(frontend)/_components/content/PageShell'
import { buttonClasses } from '@/app/(frontend)/_components/ui/Button'
import { isLocale } from '@/i18n/config'
import { sites } from '@/site/config'
import { buildAlternates } from '@/i18n/alternates'
import { printStore, printPath } from '@/support/printStore'

type Props = { params: Promise<{ site: string; locale: string }> }
const copy = {
  en: {
    title: 'Tide window',
    label: 'Advertisement · Printed to order',
    intro:
      'An everyday tote with a quiet corner of the coast. A spotted seal surfaces between sunset and a distant lighthouse.',
    alt: 'Round illustration of a seal above green waves, with a lighthouse and orange sun.',
    credit:
      'AI-assisted illustration. This preview shows the artwork. See the shop for the finished product.',
    partner: 'Independent seller',
    checked: 'Listing checked',
    conditions:
      'The seller lists the total price, delivery area, cancellation terms and returns in the shop. Check these before placing an order.',
    external:
      'You will leave SeaLife.Info for a Printify store. The seller and Printify handle orders and customer data. SeaLife.Info receives no buyer details. This purchase does not fund a rescue center.',
    open: 'Visit the seller on Printify',
    terms: 'Site terms',
    privacy: 'Privacy',
  },
  ru: {
    title: 'Окно в море',
    label: 'Реклама · Печать на заказ',
    intro:
      'Сумка для повседневных дел с кусочком побережья. На горизонте виден маяк, а из воды на закате выглядывает пятнистый тюлень.',
    alt: 'Круглый рисунок с тюленем над зелёными волнами, маяком и оранжевым солнцем.',
    credit:
      'Рисунок создан с участием ИИ. Здесь показан принт. Готовое изделие можно увидеть в магазине.',
    partner: 'Независимый продавец',
    checked: 'Карточка товара проверена',
    conditions:
      'Перед заказом проверьте у продавца итоговую цену, доступность доставки, условия отмены и возврата.',
    external:
      'Вы перейдёте в магазин на Printify. Заказы и данные покупателей обрабатывают продавец и Printify. «Тюлень.Инфо» не получает сведения о покупателях. Деньги за покупку не поступают в центры спасения.',
    open: 'К продавцу на Printify',
    terms: 'Условия сайта',
    privacy: 'Конфиденциальность',
  },
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site, locale } = await params
  if (site !== 'sealife' || !isLocale(locale) || !printStore()) return {}
  return {
    title: copy[locale].title,
    robots: { index: false, follow: false },
    alternates: buildAlternates(printPath, locale, sites.sealife),
  }
}

export default async function PrintPage({ params }: Props) {
  await connection()
  const { site, locale } = await params
  if (site !== 'sealife' || !isLocale(locale)) notFound()
  const listing = printStore()
  if (!listing) notFound()
  const labels = copy[locale]
  const link = 'inline-flex min-h-8 items-center text-link underline underline-offset-2'
  return (
    <PageShell locale={locale} title={labels.title}>
      <p className="mt-4 font-mono text-sm text-muted">{labels.label}</p>
      <div className="mt-4 grid gap-8 md:grid-cols-2 md:items-center">
        <figure className="min-w-0">
          <Image
            src="/brand/sealife/tide-window.svg"
            width={450}
            height={540}
            unoptimized
            className="mx-auto h-auto w-full max-w-96"
            alt={labels.alt}
          />
          <figcaption className="mx-auto mt-1 max-w-96 text-sm text-muted">
            {labels.credit}
          </figcaption>
        </figure>
        <div className="min-w-0 space-y-4">
          <p className="text-lg">{labels.intro}</p>
          <dl className="rounded-card border border-border bg-surface p-4">
            <dt className="text-sm text-muted">{labels.partner}</dt>
            <dd className="font-semibold wrap-anywhere">
              <bdi>{listing.seller}</bdi>
            </dd>
            <dt className="mt-2 text-sm text-muted">{labels.checked}</dt>
            <dd>
              <time dateTime={listing.checkedOn}>{listing.checkedOn}</time>
            </dd>
          </dl>
          <p>{labels.conditions}</p>
          <p className="text-sm text-muted">{labels.external}</p>
          <a
            href={listing.href}
            className={buttonClasses('primary')}
            referrerPolicy="no-referrer"
            rel="noopener noreferrer nofollow sponsored"
          >
            {labels.open}
            <span aria-hidden="true" className="ms-2">
              ↗
            </span>
          </a>
          <div className="flex flex-wrap gap-4">
            <Link href={'/' + locale + '/terms'} className={link}>
              {labels.terms}
            </Link>
            <Link href={'/' + locale + '/privacy'} className={link}>
              {labels.privacy}
            </Link>
          </div>
        </div>
      </div>
    </PageShell>
  )
}

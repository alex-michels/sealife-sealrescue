import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { ImageResponse } from 'next/og'
import { sites } from './config'
import { ShareCard } from './shareCard'
import type { ShareInput } from './shareCardPath'

async function localFonts() {
  const root = path.join(process.cwd(), 'public/brand/sealife/onest')
  const fonts = await Promise.all([
    readFile(path.join(root, 'onest-latin-700-normal.woff')),
    readFile(path.join(root, 'onest-cyrillic-700-normal.woff')),
    readFile(path.join(root, 'onest-latin-ext-700-normal.woff')),
  ])
  return fonts.map((data, i) => ({
    name: ['Onest', 'OnestCyrillic', 'OnestExtended'][i],
    data,
    weight: 700 as const,
    style: 'normal' as const,
  }))
}

let fonts: ReturnType<typeof localFonts> | undefined

// next/og can request emoji and fallback fonts for unsupported glyphs. Restrict its input
// to the bundled scripts, leaving the full editorial title intact in the HTML and alt.
export function cardText(value: string) {
  return value
    .slice(0, 1024)
    .normalize('NFC')
    .replace(/[^\x20-\x7e\u00c0-\u017fА-Яа-яЁё«»„“”‘’…–—№°·×]+/gu, ' ')
    .replace(/ +/g, ' ')
    .trim()
}

export async function renderShareCard({
  locale,
  kind,
  title,
}: Pick<ShareInput, 'locale' | 'kind' | 'title'>) {
  fonts ??= localFonts().catch((error: unknown) => {
    fonts = undefined
    throw error
  })
  const image = new ImageResponse(
    <ShareCard
      locale={locale}
      kind={kind}
      title={cardText(title) || sites.sealife.brand[locale]}
    />,
    { width: 1200, height: 630, fonts: await fonts },
  )
  // Consume the stream before returning 200. A rendering error must not cache a partial PNG.
  return new Uint8Array(await image.arrayBuffer())
}

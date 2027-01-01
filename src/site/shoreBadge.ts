import type { Locale } from '../i18n/config'
import { shore, spots, type Spot } from '../content/shoreBadges'
import { sites } from './config'

// Downloaded SVGs live outside the site stylesheet. Keep these illustration
// roles aligned with the self-contained SeaLife share cards.
const ink = '#15303a'
const foam = '#f4f7f8'
const glow = '#f3d9aa'
const signal = '#ee5a36'
const sea = '#337e90'
const turquoise = '#1e5b5b'

const motifs: Record<Spot, string> = {
  seal: `<path d="M92 186c-17-33-36-24-34-5 2 15 23 22 38 25" fill="#92abb0"/>
    <path d="M98 202c-3-18 2-23 5-33-6-10-8-16-8-27 0-35 26-59 65-59s65 24 65 59c0 12-4 22-10 30l6 30" fill="#92abb0"/>
    <path d="M122 196q1-23 18-31h40q17 8 18 31" fill="${foam}" stroke="none"/>
    <path d="M129 107q15-9 29-8" stroke="${foam}" opacity=".6" stroke-width="8"/>
    <g fill="${ink}">
      <circle cx="133" cy="134" r="7"/><path d="M179 134q7-9 16 0" fill="none" stroke-width="6"/>
      <circle cx="131" cy="132" r="3" fill="${foam}" stroke="none"/>
      <ellipse cx="160" cy="158" rx="31" ry="17" fill="#f6f1e4" stroke="none"/>
      <path d="M152 151q8-3 16 0-8 12-16 0Z"/>
    </g>
    <path d="M160 157v6m-11 0q5 6 11 0 6 6 11 0M137 153l-24-4m24 11-27 3m73-10 24-4m-24 11 27 3" fill="none" stroke-width="3"/>`,
  sail: `<path d="M165 85v96" />
    <path d="M165 86l32 8-32 9Z" fill="${signal}"/>
    <path d="M155 96q-39 28-68 69h68q-17-37 0-69Z" fill="${foam}"/>
    <path d="M176 111q35 24 47 54h-47Z" fill="${glow}"/>
    <path d="M80 177h158l-24 29H102Z" fill="${signal}"/>
    <path d="M101 188h79" stroke="${foam}"/>
    <path d="M85 114q9-3 14 4 3-10 12-12M210 89q9-3 13 3 2-7 12-8" fill="none" stroke-width="3"/>`,
  light: `<path d="M139 119 50 131l20-36Zm42 0 89 12-20-36Z" fill="${glow}" stroke="none"/>
    <path d="M126 206l13-64h42l13 64Z" fill="${foam}"/>
    <path d="M135 157h50l4 24h-58Z" fill="${signal}"/>
    <path d="M123 131h74v11h-74Z" fill="${turquoise}"/>
    <path d="M139 103h42v28h-42Z" fill="${glow}"/>
    <path d="M132 103h56l-28-20Z" fill="${signal}"/>
    <path d="M160 82v-6m0 36v9m-35 1v10m70-10v10"/>
    <path d="M151 206v-11a9 9 0 0 1 18 0v11" fill="${ink}"/>`,
}

// Only closed, localized choices enter the file. Order comes from this visit, never an identity.
export function badgeUrl(locale: Locale, spot: Spot, found: readonly Spot[]): string | null {
  const number = found.indexOf(spot) + 1
  if (!number) return null
  const title = shore[locale][spot].title
  const brand = sites.sealife.brand[locale]
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 320 320" lang="${locale}">
  <title>${title} · ${brand}</title>
  <circle cx="160" cy="160" r="158" fill="${ink}"/>
  <circle cx="160" cy="160" r="148" fill="${turquoise}" stroke="${foam}" stroke-width="3" stroke-dasharray="7 5"/>
  <circle cx="160" cy="160" r="138" fill="${ink}" stroke="${glow}" stroke-width="2"/>
  <path d="M34 157l8-8 8 8-8 8Zm236 0 8-8 8 8-8 8Z" fill="${glow}"/>
  <ellipse cx="160" cy="147" rx="101" ry="84" fill="#d5e7ee"/>
  <defs><clipPath id="window"><ellipse cx="160" cy="147" rx="101" ry="84"/></clipPath></defs>
  <g clip-path="url(#window)">
    <circle cx="212" cy="124" r="33" fill="${glow}"/>
    <path d="M60 155q38-19 76 1t55 4q50-22 72-4v60H60Z" fill="#6ba9b7"/>
    <g fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
      ${motifs[spot]}
    </g>
    <path d="M54 190q25 12 50 0t50 0 50 0 62 0v48H54Z" fill="${sea}" stroke="${foam}" stroke-width="4"/>
    <path d="M90 208q25-9 45 0t48 0 51 0" fill="none" stroke="#b8e3df" stroke-width="3" stroke-linecap="round"/>
  </g>
  <g text-anchor="middle" fill="${foam}" font-family="sans-serif" font-weight="700">
    <text x="160" y="52" font-size="16" letter-spacing="1">${brand}</text>
    <text x="160" y="254" font-size="16">${title}</text>
    <text x="160" y="277" font-size="14" letter-spacing="3" fill="${glow}">0${number} / 0${spots.length}</text>
  </g>
</svg>`
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}

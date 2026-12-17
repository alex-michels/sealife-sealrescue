import { typeLabel } from '../content/contentTypes'
import type { Locale } from '../i18n/config'
import { sites } from './config'

export type ShareCardKind = 'article' | 'news' | 'meme' | 'quiz' | 'game'

// ImageResponse renders outside the frontend stylesheet. Keep the brand roles in
// sync with globals.css and use the extra sea and coat tones only in the illustration.
const color = {
  background: '#edf1f3',
  heading: '#15303a',
  brand: '#1e5b5b',
  section: '#2c6a8f',
  accent: '#ee5a36',
  accentShade: '#be3f22',
  sky: '#d5e7ee',
  sun: '#f3d9aa',
  cloud: '#f4f7f8',
  horizon: '#a8cbd7',
  swell: '#6ba9b7',
  wave: '#337e90',
  deepWater: '#185465',
  glint: '#b8e3df',
  foam: '#f4f7f8',
  outline: '#15303a',
  coat: '#92abb0',
  coatShade: '#60828a',
  spots: '#456872',
  cheek: '#c4d2ce',
  breast: '#e7e4d8',
  muzzle: '#f6f1e4',
  eye: '#102a33',
  whisker: '#2b4a52',
} as const

// Approximate the advance of Onest Bold in em. Reserve a little space at the
// right edge for the final glyph and keep the illustration outside the text box.
function advance(char: string) {
  if (" ilI.,:;!|’'‘".includes(char)) return 0.3
  if ('frtj()[]-«»"'.includes(char)) return 0.42
  if ('ШЩЖЮФЫМW@%—…'.includes(char)) return 1.02
  if ('шщжюфымmwДЦОХQGM&'.includes(char)) return 0.84
  if (/[A-ZА-ЯЁ]/u.test(char)) return 0.73
  if ('абвгезсклопртхчьэяёaceksuvxyz'.includes(char)) return 0.59
  return 0.65
}

function width(text: string) {
  return Array.from(text).reduce((total, char) => total + advance(char), 0)
}

function rowsFor(words: string[], max: number) {
  const rows: string[] = []
  let line = ''
  for (const word of words) {
    const next = line ? line + ' ' + word : word
    if (width(next) <= max) {
      line = next
      continue
    }
    if (line) rows.push(line)
    line = word
    // Extremely long words are split only if they cannot fit on a line alone.
    while (width(line) > max && rows.length < 5) {
      let end = 0
      let used = 0
      while (end < line.length && used + advance(line[end]) <= max) {
        used += advance(line[end])
        end++
      }
      rows.push(line.slice(0, end))
      line = line.slice(end)
    }
    if (rows.length >= 5) break
  }
  if (line) rows.push(line)
  return rows
}

function headline(title: string) {
  const words = title.trim().replace(/\s+/gu, ' ').slice(0, 512).split(' ')
  const widest = Math.max(...words.map(width))
  for (const size of [96, 88, 80, 72, 66, 60, 54, 49, 44]) {
    const max = 584 / size
    if (widest > max && size > 44) continue
    const lines = rowsFor(words, max)
    if (lines.length <= 5 && lines.length * size * 1.08 <= 320) {
      // Avoid a single short word on the last line when a more even break fits.
      const balanced = widest > max ? lines : rowsFor(words, Math.max(widest, max * 0.88))
      return { size, lines: balanced.length === lines.length ? balanced : lines }
    }
  }
  const lines = rowsFor(words, 584 / 44).slice(0, 5)
  let last = lines[4]
  while (width(last + '…') > 584 / 44) last = last.slice(0, -1)
  lines[4] = last.trimEnd() + '…'
  return { size: 44, lines }
}

function Seascape() {
  return (
    <svg
      width="1200"
      height="630"
      viewBox="0 0 1200 630"
      style={{ position: 'absolute', top: 0, left: 0 }}
    >
      {/* Masthead mark, drawn at its final size for a crisp small preview. */}
      <g transform="translate(66 54)">
        <circle cx="27" cy="27" r="27" fill={color.brand} />
        <path
          d="M8 29C15 29 15 16 28 16C39 16 43 26 46 29Q39 33 32 30Q25 27 19 30Q13 33 8 29Z"
          fill={color.cloud}
        />
        <circle cx="23" cy="23" r="2.2" fill={color.brand} />
        <path
          d="M11 36Q16 39 22 36T33 36T44 36"
          stroke={color.glint}
          strokeWidth="3"
          strokeLinecap="round"
          fill="none"
        />
      </g>

      {/* Fog bank, low sun, two distant gulls and a headland. */}
      <circle cx="990" cy="333" r="286" fill={color.sky} />
      <circle cx="1061" cy="178" r="92" fill={color.sun} />
      <path
        d="M1023 156Q1063 146 1110 147Q1158 130 1210 141V156ZM646 240Q711 225 780 228L851 240Z"
        fill={color.background}
      />
      <path
        d="M711 335Q780 274 854 298L1220 262V454L742 420Q715 389 711 335Z"
        fill={color.horizon}
      />
      <path
        d="M740 125Q762 119 781 139Q789 114 815 109M839 76Q855 73 867 88Q874 72 889 70"
        fill="none"
        stroke={color.section}
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M0 566C182 556 199 524 346 543S520 561 628 503S701 374 846 367L1200 320V630H0Z"
        fill={color.horizon}
      />
      <path
        d="M583 542Q694 483 755 431Q836 363 1000 413Q1102 390 1200 375V630H583Z"
        fill={color.swell}
      />

      {/* A harbour seal rising through the swell. The head tips towards the headline. */}
      <g transform="rotate(-9 948 323)" strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M783 532C795 481 775 415 760 366C734 280 767 182 851 153C922 127 1015 139 1072 198C1126 252 1120 316 1132 369C1143 421 1180 471 1218 523L1180 623L791 595Z"
          fill={color.coat}
          stroke={color.outline}
          strokeWidth="6"
        />
        <path
          d="M1020 167C1070 200 1087 254 1082 307C1075 376 1031 397 1044 456C1050 480 1082 525 1123 550L1197 523C1144 447 1123 397 1115 306C1109 233 1078 192 1020 167Z"
          fill={color.coatShade}
        />
        <path
          d="M778 389C798 428 864 457 945 425C996 405 1018 375 1043 361C1007 420 917 461 903 532L800 537Q805 461 778 389Z"
          fill={color.cheek}
        />
        <path
          d="M789 417C819 449 873 450 930 435C884 468 889 511 890 553L800 550Q805 477 789 417Z"
          fill={color.breast}
        />
        <path
          d="M777 335C766 296 782 249 812 244C843 239 842 270 875 274C913 280 939 229 981 232C1039 237 1054 298 1031 349C1013 388 960 420 913 425C850 434 792 411 777 335Z"
          fill={color.cheek}
        />
        <path
          d="M787 365C818 379 966 368 1008 359C988 401 929 419 892 418C843 419 806 404 787 365Z"
          fill={color.breast}
        />

        {/* Dappled crown and shoulder. */}
        <g fill={color.coatShade}>
          <ellipse cx="835" cy="201" rx="14" ry="8" transform="rotate(-25 835 201)" />
          <ellipse cx="866" cy="211" rx="7" ry="5" />
          <ellipse cx="879" cy="179" rx="10" ry="6" />
          <ellipse cx="916" cy="202" rx="16" ry="10" />
          <ellipse cx="950" cy="177" rx="8" ry="6" />
          <ellipse cx="970" cy="201" rx="12" ry="7" transform="rotate(18 970 201)" />
          <ellipse cx="1018" cy="214" rx="7" ry="5" />
          <ellipse cx="1051" cy="254" rx="9" ry="14" transform="rotate(-32 1051 254)" />
          <circle cx="790" cy="236" r="5" />
          <circle cx="1054" cy="298" r="6" />
          <ellipse cx="996" cy="426" rx="12" ry="9" />
          <circle cx="962" cy="458" r="7" />
          <ellipse cx="1009" cy="471" rx="18" ry="12" />
        </g>
        <g fill={color.spots}>
          <ellipse cx="1095" cy="292" rx="6" ry="12" />
          <ellipse cx="1083" cy="359" rx="9" ry="14" transform="rotate(18 1083 359)" />
          <circle cx="1105" cy="386" r="7" />
          <ellipse cx="1070" cy="412" rx="13" ry="18" transform="rotate(21 1070 412)" />
          <ellipse cx="1107" cy="442" rx="8" ry="11" />
          <ellipse cx="1132" cy="475" rx="17" ry="10" transform="rotate(46 1132 475)" />
          <circle cx="1064" cy="463" r="6" />
        </g>
        <path
          d="M806 213Q831 175 901 161M919 159L936 160"
          fill="none"
          stroke={color.cloud}
          strokeWidth="7"
          opacity=".7"
        />

        {/* Lids, reflected light and the two lobes of the muzzle. */}
        <path
          d="M792 257Q806 238 831 245M945 241Q978 216 1008 244"
          fill="none"
          stroke={color.coatShade}
          strokeWidth="5"
        />
        <ellipse cx="815" cy="275" rx="20" ry="25" fill={color.eye} />
        <ellipse cx="979" cy="271" rx="25" ry="29" fill={color.eye} />
        <path
          d="M805 289Q819 301 827 284M967 289Q986 301 995 281"
          fill="none"
          stroke={color.coatShade}
          strokeWidth="4"
        />
        <g fill={color.foam}>
          <circle cx="808" cy="265" r="6" />
          <circle cx="970" cy="259" r="8" />
          <circle cx="825" cy="280" r="2.5" />
          <circle cx="991" cy="274" r="3" />
        </g>
        <path
          d="M892 309C844 290 787 307 791 347C795 388 851 395 891 367C946 406 1015 381 1002 336C994 308 936 288 892 309Z"
          fill={color.muzzle}
        />
        <path
          d="M858 315C860 301 913 298 920 313C926 328 900 346 891 345C881 345 854 329 858 315Z"
          fill={color.outline}
        />
        <path d="M872 315Q888 309 902 313" fill="none" stroke={color.coatShade} strokeWidth="5" />
        <path
          d="M891 343V362M850 362Q868 380 891 362Q917 382 942 361"
          fill="none"
          stroke={color.outline}
          strokeWidth="5"
        />
        <path d="M876 390Q891 397 910 389" fill="none" stroke={color.coat} strokeWidth="4" />
        <g fill={color.whisker}>
          <circle cx="833" cy="330" r="3" />
          <circle cx="847" cy="341" r="3" />
          <circle cx="832" cy="354" r="3" />
          <circle cx="949" cy="329" r="3" />
          <circle cx="933" cy="341" r="3" />
          <circle cx="956" cy="355" r="3" />
        </g>
        <path
          d="M820 328Q754 299 688 309M820 339Q747 326 684 343M819 349Q751 348 690 382M824 360Q767 373 727 405M961 325Q1032 297 1122 305M965 337Q1055 320 1150 346M970 348Q1067 352 1138 389M967 360Q1057 378 1109 424"
          fill="none"
          stroke={color.whisker}
          strokeWidth="3.5"
        />
      </g>

      {/* Floating buoy and its light stripe. */}
      <g
        transform="translate(674 500) rotate(12)"
        stroke={color.outline}
        strokeWidth="4"
        strokeLinejoin="round"
      >
        <circle cy="-82" r="10" strokeWidth="5" fill="none" />
        <path d="M-29 -14L-12 -72H12L29 -14Z" fill={color.accent} />
        <path d="M-15 -54H15L20 -35H-20Z" fill={color.foam} stroke="none" />
        <path d="M-43 -17Q-44 -25 -34 -25H34Q44 -25 43 -17L31 8H-31Z" fill={color.accentShade} />
        <path d="M-37 -17H36" stroke={color.accent} strokeWidth="8" strokeLinecap="round" />
      </g>

      {/* Waves wrap in front of both subjects. */}
      <path
        d="M0 580C156 520 230 615 397 569S554 460 699 497C816 528 852 556 982 504S1122 431 1200 465V630H0Z"
        fill={color.wave}
      />
      <path
        d="M477 540Q595 464 691 495T870 540Q968 524 1037 480Q1091 446 1152 450Q1083 421 1006 465C865 549 828 518 705 487Q586 453 477 540Z"
        fill={color.foam}
      />
      <path
        d="M0 598C174 534 319 668 539 567C706 490 771 637 958 561C1071 515 1111 477 1200 506V630H0Z"
        fill={color.deepWater}
      />
      <path
        d="M53 563Q108 551 173 562M196 566L213 570M414 591Q452 585 502 563M572 518Q601 507 634 509M736 531Q792 551 823 551M1053 493Q1110 463 1168 476M1040 573Q1117 528 1171 541M630 578Q659 574 695 586M719 592L744 597"
        fill="none"
        stroke={color.glint}
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M757 473Q774 477 777 499Q750 487 757 473ZM1154 427Q1149 399 1168 386Q1182 397 1154 427Z"
        fill={color.foam}
      />
      <circle cx="748" cy="460" r="5" fill={color.foam} />
      <circle cx="1184" cy="421" r="6" fill={color.foam} />
    </svg>
  )
}

export function ShareCard({
  locale,
  kind,
  title,
}: {
  locale: Locale
  kind: ShareCardKind
  title: string
}) {
  const brand = sites.sealife.brand[locale]
  const category =
    kind === 'quiz'
      ? { ru: 'Квиз', en: 'Quiz' }[locale]
      : kind === 'game'
        ? { ru: 'Игра', en: 'Game' }[locale]
        : typeLabel(kind, locale)
  const { size, lines } = headline(title.trim() || brand)
  return (
    <div
      style={{
        display: 'flex',
        width: 1200,
        height: 630,
        backgroundColor: color.background,
        fontFamily: 'Onest, OnestCyrillic, OnestExtended',
        fontWeight: 700,
      }}
    >
      <Seascape />
      <div
        style={{
          position: 'absolute',
          left: 135,
          top: 56,
          color: color.brand,
          fontSize: 41,
          letterSpacing: -1.6,
        }}
      >
        {brand}
      </div>
      <div
        style={{
          position: 'absolute',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          left: 66,
          top: 121,
          width: 600,
          height: 380,
          color: color.heading,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            color: color.section,
            fontSize: 23,
            letterSpacing: 3,
            marginBottom: 16,
          }}
        >
          <div
            style={{
              width: 13,
              height: 13,
              marginRight: 13,
              borderRadius: 7,
              backgroundColor: color.accent,
            }}
          />
          {category.toUpperCase()}
        </div>
        {lines.map((line, i) => (
          <div
            key={i}
            style={{
              fontSize: size,
              lineHeight: 1.08,
              letterSpacing: -size * 0.035,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {line}
          </div>
        ))}
      </div>
    </div>
  )
}

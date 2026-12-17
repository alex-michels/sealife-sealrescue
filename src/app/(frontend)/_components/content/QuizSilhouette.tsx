// The localized question is the text equivalent. Keep species names out of the picture.
const light = 'var(--color-surface-info)'

function Eye({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M-5.7 0Q0-7 5.7-1Q1 6-5.7 0Z" fill={light} />
      <circle r="2.8" cy="-.5" />
      <circle r="1.2" cx=".9" cy="-1.5" fill={light} />
    </g>
  )
}

function drawProfile(cue: string) {
  switch (cue) {
    case 'elephant':
      return (
        <>
          <path d="M62 112Q47 107 34 99C28 96 24 99 29 104L38 114Q23 111 15 116L18 120L17 123L23 125L26 129Q39 132 66 128Z" />
          <path d="M45 115C83 109 88 90 132 82C155 78 173 81 193 58C205 44 214 22 233 16Q249 10 263 18C269 22 277 19 286 26C300 36 303 54 298 69C297 74 280 72 278 68Q276 64 279 57C281 51 277 47 274 48L271 49Q273 54 270 57L265 60Q262 64 261 78C259 107 244 124 220 130C181 140 116 139 85 134Q55 132 45 127Z" />
          <Eye x={253} y={31} />
          <g fill="none" stroke={light} strokeWidth="2" strokeLinecap="round">
            <path d="M268 29Q260 41 276 48M281 40Q286 36 292 39M277 33L285 32M284 66Q285 59 293 62M252 50Q261 47 271 52" />
            <path d="M238 45Q240 54 246 58M228 39Q225 57 248 63M216 52Q217 68 239 76M237 66Q243 70 250 70M205 72L216 80M244 88L254 82M238 93L244 95" />
            <path d="M38 115Q47 121 60 120M42 125L26 121M192 104Q206 106 209 121L217 134M177 116Q176 128 191 136" />
          </g>
          <path
            d="M257 46L273 49M257 47L271 54M257 48L266 57"
            fill="none"
            stroke={light}
            strokeWidth="1.4"
          />
          <path d="M179 109Q191 99 201 116Q209 130 224 134C231 137 231 141 227 141L223 143L216 142L214 145Q184 143 179 124Z" />
          <path d="M209 131L225 140M198 130L215 142" stroke={light} strokeWidth="1.5" />
        </>
      )
    case 'bearded':
      return (
        <>
          <path d="M238 88Q260 88 276 74C283 69 290 68 287 75L281 86Q294 78 304 81L301 86L303 88L296 93L296 96Q278 106 245 104Z" />
          <path d="M50 71C78 62 91 39 141 36C205 32 228 71 266 86L260 102Q199 125 118 121C70 122 39 106 50 71Z" />
          <path d="M65 96L47 121Q39 126 36 136L41 136L43 140L49 138L52 140Q66 138 88 108Z" />
          <path d="M25 81C33 72 33 51 59 47C87 42 110 64 101 91Q98 109 69 111Q47 111 39 102C29 102 20 89 25 81Z" />
          <Eye x={40} y={71} />
          <Eye x={72} y={70} />
          <g stroke={light} strokeLinecap="round" fill="none">
            <path
              d="M29 73C36 53 44 46 63 45M81 57Q95 63 98 77M96 90Q94 109 75 110M41 83L47 87L53 82M47 87V91M41 94Q46 90 54 94"
              strokeWidth="2"
            />
            <path
              d="M118 87C122 103 110 108 124 125L139 142L161 135M146 87Q146 109 155 116"
              strokeWidth="2.2"
            />
          </g>
          <path d="M120 91C131 85 143 91 145 106L159 131L155 132L154 136L149 135L146 139L141 138L138 141L122 125Q116 117 120 91Z" />
          <path
            d="M143 116L154 134M137 119L148 137M131 121L141 139M268 94L287 84"
            stroke={light}
            strokeWidth="1.6"
          />
          <g fill="none" strokeLinecap="round">
            <path
              d="M37 84Q14 89 9 109M37 88Q18 98 19 119M37 92Q28 105 29 124M42 94Q36 110 42 129M53 93Q50 112 56 129M60 90Q60 113 69 130M66 87Q72 109 82 122M71 85Q84 102 95 111"
              stroke="currentColor"
              strokeWidth="3.2"
            />
            <path
              d="M37 84Q15 89 10 106M37 88Q18 98 19 116M37 92Q28 105 29 121M42 94Q36 110 42 127M53 93Q50 112 56 127M60 90Q60 113 68 128M66 87Q72 109 81 121M71 85Q84 102 95 111"
              stroke={light}
              strokeWidth="1.8"
            />
          </g>
        </>
      )
    case 'hooded':
      return (
        <>
          <path d="M246 101C266 99 284 106 302 99L301 105L305 107L301 111L302 114L297 116Q281 116 272 112Q282 123 295 125Q299 130 290 130Q266 129 246 113Z" />
          <path d="M29 62Q29 53 47 48Q71 29 93 43C115 55 124 54 143 54C203 50 217 85 263 101L254 116Q229 115 195 125C155 136 101 135 82 118C66 105 68 84 47 79Q36 77 35 70Q26 69 29 62Z" />
          <path d="M32 57C17 46 20 26 34 19C55 8 83 21 80 38Q79 47 65 51L53 59Z" />
          <Eye x={75} y={53} />
          <g fill="none" stroke={light} strokeWidth="2" strokeLinecap="round">
            <path d="M31 53Q42 47 55 48Q81 46 81 35M32 59L38 57M29 68Q47 68 54 65M89 69Q80 82 68 80M86 89L77 91M259 108L278 110" />
            <path d="M118 93Q131 85 149 98L176 119M113 104Q121 121 144 129" />
          </g>
          <path d="M119 97Q126 88 146 99L186 123L177 124L178 127L171 127L170 130L163 129Q134 127 119 111Z" />
          <path d="M150 110L179 124M143 114L169 128" stroke={light} strokeWidth="1.6" />
          <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="M40 62Q21 61 12 68M41 64Q24 68 17 76M44 66L28 80" />
          </g>
          <path d="M41 61L29 62M44 64L32 68M47 65L37 74" stroke={light} strokeWidth="1.5" />
          <g fill={light}>
            <ellipse cx="106" cy="73" rx="4" ry="2.5" />
            <ellipse cx="126" cy="65" rx="6" ry="3" />
            <ellipse cx="142" cy="78" rx="3" ry="2.5" />
            <ellipse cx="155" cy="68" rx="4" ry="2" />
            <ellipse cx="168" cy="86" rx="6" ry="3" />
            <ellipse cx="193" cy="84" rx="3" ry="2" />
            <ellipse cx="185" cy="103" rx="5" ry="3" />
            <ellipse cx="206" cy="98" rx="4" ry="2" />
          </g>
        </>
      )
    case 'ribbon':
      return (
        <>
          <path d="M78 75C47 77 30 66 16 48Q12 48 14 57L12 60L17 67L14 71L31 86Q17 85 12 96L16 100L15 104L20 105L20 109Q41 110 80 95Z" />
          <path d="M42 79C86 84 120 48 178 48C217 48 235 47 251 32Q267 19 287 29L301 32C311 35 310 44 304 48Q303 56 291 60C268 68 250 91 221 105Q162 131 103 108L47 96Z" />
          <path
            d="M97 70Q103 87 90 103L104 106Q119 88 111 65ZM216 50Q218 72 248 86L259 77Q235 65 230 46Z"
            fill={light}
          />
          <path
            d="M133 80C139 57 183 53 202 72C217 91 201 108 180 110Q132 115 133 80Z"
            fill={light}
          />
          <path d="M146 82C151 66 180 66 191 79Q199 90 182 99Q146 104 146 82Z" />
          <path
            d="M177 83Q187 88 176 107Q166 117 142 122Q136 124 130 136L136 137L137 140L144 139L146 141L155 137C190 124 205 100 191 84"
            stroke={light}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <Eye x={277} y={39} />
          <g fill="none" stroke={light} strokeLinecap="round" strokeWidth="1.8">
            <path d="M301 38L305 37M286 49Q293 51 304 47M48 91L28 88M36 82L22 71M158 127L139 136M163 129L148 138" />
          </g>
          <path
            d="M294 44L314 42M294 46L313 48M293 48L309 54"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </>
      )
    default:
      return null
  }
}

export function QuizSilhouette({ cue }: { cue: string }) {
  const shape = drawProfile(cue)
  if (!shape) return null
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 320 156"
      className="mx-auto block w-full max-w-sm text-heading"
      fill="currentColor"
    >
      {shape}
    </svg>
  )
}

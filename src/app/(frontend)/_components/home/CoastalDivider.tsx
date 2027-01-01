import { BadgePocket, BeachMark } from './BadgeTrail'

/** The central marks replace two whisker flourishes on the SeaLife homepage. */
export function CoastalDivider({ spot }: { spot: 'sail' | 'light' }) {
  return (
    <>
      <div className="my-4 flex items-center gap-3 text-primary">
        <span className="h-px flex-1 bg-border" />
        <BeachMark spot={spot}>
          <svg
            aria-hidden="true"
            focusable="false"
            width="72"
            height="40"
            viewBox="0 0 72 40"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M7 23h1m5-5h1m45 5h1m4-5h1" strokeWidth="3" />
            {spot === 'sail' ? (
              <>
                <path d="M36 5v20m-4-15-10 11h10Zm8 2 9 9h-9Z" />
                <path d="M20 25h32l-5 5H25Z" className="fill-accent" />
              </>
            ) : (
              <>
                <path d="M27 30l4-16h10l4 16M28 14h16m-12 0V9h8v5M30 9l6-5 6 5Z" />
                <path d="M30 19h12l1 5H29Z" className="fill-accent" />
                <path d="M22 9l4 2-4 2m28-4-4 2 4 2" />
              </>
            )}
            <path d="M16 33q5-3 10 0t10 0 10 0 10 0" className="stroke-heading-sub" />
          </svg>
        </BeachMark>
        <span className="h-px flex-1 bg-border" />
      </div>
      <BadgePocket spot={spot} />
    </>
  )
}

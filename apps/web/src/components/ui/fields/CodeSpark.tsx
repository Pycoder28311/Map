// The lightning between two boxes of a CodeField, in pixels: two bolts shown in turn, so it crackles

const H = 12
/** A bolt's height at each of its columns: a jagged line that starts and ends in the middle */
const BOLTS = {
  narrow: ['6 6 3 4 8 9 5 6 6', '6 7 9 6 3 4 7 6 6'],
  wide: ['6 6 4 3 5 8 9 7 4 2 4 7 9 8 6 5 6 6', '6 7 8 9 6 4 3 5 8 10 8 5 3 4 6 7 6 6'],
}

/** The bolt's pixels as an SVG path: each column goes from the height before it to its own; `grow` makes it thicker (its glow) */
function boltPath(heights: string, grow = 0): string {
  const ys = heights.split(' ').map(Number)
  return ys
    .map((y, x) => {
      const before = ys[Math.max(0, x - 1)]!
      const top = Math.min(y, before) - grow
      return `M${x} ${top}h1V${Math.max(y, before) + 1 + grow}h-1z`
    })
    .join('')
}

type Props = {
  /** Both its boxes are filled */
  on: boolean
  /** The middle one of the row: a wider gap */
  wide: boolean
  /** When it strikes (ms) */
  delay: number
  /** Its place in the row, boxes and gaps together: when the light of a submitted code passes it */
  place: number
}

export default function CodeSpark({ on, wide, delay, place }: Props) {
  const bolts = BOLTS[wide ? 'wide' : 'narrow']
  return (
    <span
      aria-hidden
      data-on={on || undefined}
      style={{ ['--strike' as string]: `${delay}ms`, ['--place' as string]: place }}
      className={`code-spark pointer-events-none relative z-10 h-6 ${wide ? 'min-w-4 flex-[2.75]' : 'min-w-1.5 flex-1'}`}
    >
      {/* (over the boxes' borders at both ends) */}
      <svg viewBox={`0 0 ${bolts[0]!.split(' ').length} ${H}`} preserveAspectRatio="none" shapeRendering="crispEdges" className="absolute inset-y-0 -left-0.5 h-full w-[calc(100%+4px)]">
        {bolts.map((bolt, i) => (
          <g key={i} className="code-bolt">
            <path className="code-bolt-glow" d={boltPath(bolt, 1)} />
            <path className="code-bolt-core" d={boltPath(bolt)} />
          </g>
        ))}
      </svg>
    </span>
  )
}

import type { ReactNode } from 'react'

// The one line of a CodeField (styles/codeField.css): it draws itself round each filled box, from the middle of its left side to the middle of
// its right one, and on to the next. While the code is checked a lighter stretch of it (`code-run`) goes along the whole way.

/** Round a box of 40, on its 2px border and inside its cut corners: over it and under it */
const ROUND = ['M1 20V5H5V1H35V5H39V20', 'M1 20V35H5V39H35V35H39V20']

const lines = (paths: readonly string[]): ReactNode =>
  ['code-line', 'code-run'].map((className) => paths.map((d) => <path key={className + d} className={className} d={d} pathLength={1} />))

/** Round a box, over its border */
export function BoxOutline() {
  return (
    <svg aria-hidden viewBox="0 0 40 40" className="pointer-events-none absolute inset-0 size-full">
      {lines(ROUND)}
    </svg>
  )
}

/** Between two boxes, joined once both are filled. `wide`: the middle gap. `start`: when the line gets here (ms); `place`: before which box */
export function BoxLink({ on, wide, start, place }: { on: boolean; wide: boolean; start: number; place: number }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 10 2"
      preserveAspectRatio="none"
      data-filled={on ? '' : undefined}
      style={{ ['--start' as string]: `${start}ms`, ['--place' as string]: place }}
      className={`code-link pointer-events-none h-0.5 ${wide ? 'min-w-4 flex-[2.75]' : 'min-w-1.5 flex-1'}`}
    >
      {lines(['M0 1H10'])}
    </svg>
  )
}

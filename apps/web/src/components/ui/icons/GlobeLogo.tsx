import { useEffect, useMemo, useState, type SVGProps } from 'react'
import { useAppeared } from '../loading/Loading'
import { PALETTE, ROWS, spunGlobe } from './globe'

const WIDTH = ROWS[0].length
const HEIGHT = ROWS.length
/** How long its spin takes (ms): as long as the navbar's tools slide (styles/animations.css, bar-spread) */
const SPIN_MS = 1300

/** One path per colour: each horizontal run of the same letter is one rectangle */
function pathsOf(rows: string[]) {
  const paths: Record<string, string> = {}
  rows.forEach((row, y) => {
    for (let x = 0; x < WIDTH; ) {
      let end = x + 1
      while (end < WIDTH && row[end] === row[x]) end++
      if (row[x] !== '.') paths[row[x]] = `${paths[row[x]] ?? ''}M${x} ${y}h${end - x}v1h-${end - x}z`
      x = end
    }
  })
  return Object.entries(paths)
}

/** Slow, fast, slow */
const ease = (t: number) => (1 - Math.cos(Math.PI * t)) / 2

/**
 * The logo, one path per colour, with crisp edges so the pixels stay square at any size. Give it a height (e.g. `h-10`); the width follows.
 * `spin`: the globe spins once round on its stand as the page appears (globe.ts), not with reduced motion
 */
export default function GlobeLogo({ spin = false, ...props }: SVGProps<SVGSVGElement> & { spin?: boolean }) {
  const appeared = useAppeared()
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    if (!spin || !appeared || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const startedAt = performance.now()
    let frame = requestAnimationFrame(function next(now) {
      const t = Math.min(1, Math.max(0, (now - startedAt) / SPIN_MS))
      setTurn(ease(t))
      if (t < 1) frame = requestAnimationFrame(next)
    })
    return () => cancelAnimationFrame(frame)
  }, [spin, appeared])
  const paths = useMemo(() => pathsOf(spunGlobe(turn)), [turn])

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} shapeRendering="crispEdges" aria-hidden {...props}>
      {paths.map(([letter, d]) => (
        <path key={letter} fill={PALETTE[letter]} d={d} />
      ))}
    </svg>
  )
}

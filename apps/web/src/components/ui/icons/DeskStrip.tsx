import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { useAppeared } from '../loading/Loading'
import { deskLayout, pathOf, type DeskObject } from './deskLayout'
import { DESKS, type DeskPage } from './deskSprites'

/** The size of one pixel of the strip (px) */
const PIXEL = 1.5

/** How its ends fade out */
const MASK = '[mask-image:linear-gradient(to_right,transparent,black_12%,black_70%,transparent)]'

/**
 * A faint pixel desk behind the navbar's left side: the `page`'s three tools (deskSprites.ts) far apart, each turned a little, as wide
 * and as tall as the box it is given (it fills it with whole pixels). Drawn in --desk-color (the sidebar chains' colour), fading out at
 * both ends. Pure decoration: it takes no clicks and is hidden from screen readers. Where things go: deskLayout.ts.
 * They slide out to their places once the page is loaded and seen: give it the page as its `key`, so that each page's do.
 */
export default function DeskStrip({ page, className = '' }: { page: DeskPage; className?: string }) {
  const appeared = useAppeared()
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ cols: 0, rows: 0 })

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => setSize({ cols: Math.floor(el.clientWidth / PIXEL), rows: Math.floor(el.clientHeight / PIXEL) })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const objects = useMemo<DeskObject[] | null>(() => (size.cols > 0 && size.rows > 0 ? deskLayout(DESKS[page], size.cols, size.rows) : null), [page, size])

  return (
    <div
      ref={box}
      aria-hidden
      data-appeared={appeared || undefined}
      className={`desk-strip pointer-events-none flex items-center overflow-hidden ${MASK} ${className}`}
    >
      {objects && (
        <svg viewBox={`0 0 ${size.cols} ${size.rows}`} width={size.cols * PIXEL} height={size.rows * PIXEL} shapeRendering="crispEdges">
          {objects.map((object, i) => (
            // Turned a little (desk-object, styles/animations.css); they spread out from the strip's start when their page loads (bar-spread)
            <g key={i} className="desk-object bar-spread" style={{ '--desk-angle': `${object.angle}deg`, '--spread-from': `${-Math.min(...object.ink.map((p) => p.x))}px` } as CSSProperties}>
              <path d={pathOf(object.soft)} fill="var(--desk-soft)" />
              <path d={pathOf(object.ink)} fill="var(--desk-color)" />
            </g>
          ))}
        </svg>
      )}
    </div>
  )
}

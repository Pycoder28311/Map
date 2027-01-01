import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import PopoutCorner, { PX } from './PopoutCorner'
import { bridges, separate, shifted, type OpenSpan } from './popoutMerge'

type LayerValue = {
  /** The layer's element: where the popouts' panels are portalled */
  el: HTMLDivElement | null
  /** An open popout's place (layer coordinates), or null once it closes */
  report: (id: string, span: Omit<OpenSpan, 'id'> | null) => void
  /** How far each open popout moves left so it doesn't cover its neighbour (px, ≤ 0) */
  offsets: Record<string, number>
}

const PopoutLayerContext = createContext<LayerValue | null>(null)

export function usePopoutLayer(): LayerValue {
  const value = useContext(PopoutLayerContext)
  if (!value) throw new Error('BarPopout must be inside a <PopoutLayer> (e.g. the Navbar)')
  return value
}

// The element whose right edge the bar's shadow starts at: the sidebar itself (Sidebar.tsx), which is wider than its box in the page
// while it floats open over it (a closed sidebar opened by hovering), so none of the shadow falls on it
const START_EDGE = '#sidebar'

/** The popouts' corners are three pixels of 2px (styles/pixelUnit.ts) */
const CORNER = 6

type Props = {
  children: ReactNode
  /** The bar's height (CSS), e.g. var(--sidebar-rail) */
  barHeight: string
}

/**
 * Where a bar's popouts (BarPopout) open, and the bar's shadow. One layer behind the bar, from the
 * sidebar's edge to the right: it draws the bar's shape again (hidden under the real bar) and casts
 * one shadow for it and every popout, so the shadow runs under the bar and around an open popout
 * as if the bar itself stretched, with no seam where they meet. The popouts are clipped at the bar's
 * edge while they slide out. Along the bar's bottom, over the page's top (not the sidebar's), is its border, which the popouts lie over: where one
 * is open the line goes round it (PopoutCorner). Popouts that open side by side never cover each other (one slides left
 * until they meet) and, touching, are bridged into one shape (popoutMerge.ts). Wrap the bar's content
 * in it; the bar must be `relative`. The page under it draws no shadow of its own along its top.
 */
export default function PopoutLayer({ children, barHeight }: Props) {
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  // Where the sidebar ends, as it is now (also while it floats open): the bar's shadow starts there (none falls on the sidebar)
  const [edge, setEdge] = useState(0)

  useEffect(() => {
    const sidebar = document.querySelector(START_EDGE)
    if (!sidebar) return
    const update = () => setEdge(sidebar.getBoundingClientRect().right)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(sidebar)
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [])
  const [spans, setSpans] = useState<Record<string, Omit<OpenSpan, 'id'>>>({})

  const report = useCallback((id: string, span: Omit<OpenSpan, 'id'> | null) => {
    setSpans((prev) => {
      const old = prev[id]
      if (!span) {
        if (!old) return prev
        const { [id]: _, ...rest } = prev
        return rest
      }
      if (old && old.left === span.left && old.right === span.right && old.height === span.height) return prev
      return { ...prev, [id]: span }
    })
  }, [])

  const open = Object.entries(spans).map(([id, s]) => ({ id, ...s }))
  const offsetsKey = JSON.stringify(separate(open))
  // Stable while nothing moves (popouts re-render on every change of it)
  const offsets = useMemo(() => JSON.parse(offsetsKey) as Record<string, number>, [offsetsKey])
  const placed = shifted(open, offsets)
  const joins = bridges(placed, CORNER)
  const value = useMemo(() => ({ el, report, offsets }), [el, report, offsets])

  return (
    <PopoutLayerContext.Provider value={value}>
      {children}
      {/* Behind the bar (-z): the bar's shape, its border, the popouts; one shadow for all. Only
          the panels (and bridges) take the pointer */}
      <div
        style={{ left: edge }}
        className="pointer-events-none absolute top-0 right-0 -z-10 h-screen overflow-hidden [filter:var(--chrome-drop)]"
      >
        <div className="absolute inset-x-0 top-0 bg-surface" style={{ height: barHeight }} />
        {/* The popouts: clipped at the bar's edge while they slide out */}
        <div ref={setEl} style={{ top: barHeight }} className="absolute inset-x-0 bottom-0 overflow-hidden">
          <div aria-hidden className="absolute inset-x-0 top-0 bg-(--bar-border)" style={{ height: PX }} />
          {/* Bridges (over the two popouts' facing borders) appear once both have slid out, so they never hang in the air */}
          {joins.map((b) => {
            // Over the taller one's side border too
            const left = `calc(${b.left}px - ${b.ear?.side === 'left' ? PX : '0px'})`
            const right = `calc(${b.right}px + ${b.ear?.side === 'right' ? PX : '0px'})`
            return (
              <div
                key={`${b.left}:${b.right}`}
                style={{ left, width: `calc(${right} - ${left})`, height: b.height, borderBottomWidth: PX }}
                className="absolute top-0 z-1 animate-bridge-in border-(--bar-border) bg-surface motion-reduce:animate-none"
              >
                {b.ear && <PopoutCorner side={b.ear.side === 'left' ? 'right' : 'left'} className={`top-full ${b.ear.side === 'left' ? 'left-0' : 'right-0'}`} />}
              </div>
            )
          })}
        </div>
      </div>
    </PopoutLayerContext.Provider>
  )
}

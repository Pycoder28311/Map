import { useDroppable } from '@dnd-kit/core'
import { useLayoutEffect, useState, type CSSProperties } from 'react'
import type { DropSpot, Slot } from './layout'
import { dropPreviewStyle } from './paneStyles'
import { useWorkspace } from './useWorkspace'
import { dropId, useWorkspaceDrag } from './workspaceDrag'

// Full class strings so Tailwind can detect them at build time.
/** Area that catches the pointer: a third along each edge; the centre is the middle third (all of it
 *  when it's the only spot) */
const ZONE: Record<DropSpot, string> = {
  left: 'inset-y-0 left-0 w-1/3',
  right: 'inset-y-0 right-0 w-1/3',
  top: 'inset-x-0 top-0 h-1/3',
  bottom: 'inset-x-0 bottom-0 h-1/3',
  center: 'inset-1/3',
}
/** Preview of where the panel will go (centre: it takes this panel's whole place) */
const PREVIEW: Record<DropSpot, string> = {
  left: 'inset-y-0 left-0 w-1/2',
  right: 'inset-y-0 right-0 w-1/2',
  top: 'inset-x-0 top-0 h-1/2',
  bottom: 'inset-x-0 bottom-0 h-1/2',
  center: 'inset-0',
}

/** The nearest ancestor that scrolls (the page's <main>), or null */
function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let at = el.parentElement; at; at = at.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(at).overflowY) && at.scrollHeight > at.clientHeight) return at
  }
  return null
}

/** The part of the page's scrolling area on screen (fixed, so it stays where it is however far the page is scrolled); null: none scrolls */
function useVisibleArea(anchor: HTMLElement | null): CSSProperties | null {
  const [area, setArea] = useState<CSSProperties | null>(null)
  useLayoutEffect(() => {
    const scroller = anchor && scrollerOf(anchor)
    if (!scroller) return setArea(null)
    const measure = () => {
      const r = scroller.getBoundingClientRect()
      // Inside its borders, without its scrollbar
      setArea({ position: 'fixed', left: r.left + scroller.clientLeft, top: r.top + scroller.clientTop, width: scroller.clientWidth, height: scroller.clientHeight })
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [anchor])
  return area
}

/**
 * Drop targets on one slot (useWorkspace's dropSpots), shown only while something is being dragged. On a page that scrolls (`onPage`: the
 * current page, a single panel), they cover the part of it on screen, not its top: the preview is where the pointer is, however far it is scrolled
 */
export default function DropZones({ slot, onPage = false }: { slot: Slot; /** on a page that scrolls (not a pane): covers what is on screen */ onPage?: boolean }) {
  const { dragging } = useWorkspaceDrag()
  const { dropSpots } = useWorkspace()
  const [anchor, setAnchor] = useState<HTMLDivElement | null>(null)
  const area = useVisibleArea(onPage ? anchor : null)
  // New panels only: a dragged pane shows where it lands by re-arranging the panes (usePaneRearrange)
  const spots = dragging?.kind === 'new' ? dropSpots(slot, dragging) : []
  if (spots.length === 0) return null

  return (
    <div ref={setAnchor} className="pointer-events-none absolute inset-0 z-20">
      <div className={area ? '' : 'absolute inset-0'} style={area ?? undefined}>
        {spots.map((spot) => (
          <DropZone
            key={spot}
            slot={slot}
            spot={spot}
            only={spots.length === 1}
          />
        ))}
      </div>
    </div>
  )
}

function DropZone({ slot, spot, only }: { slot: Slot; spot: DropSpot; only: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: dropId(slot, spot) })
  return (
    <>
      <div ref={setNodeRef} className={`pointer-events-auto absolute ${only ? 'inset-0' : ZONE[spot]}`} />
      {isOver && (
        <div
          style={dropPreviewStyle}
          className={`absolute border-2 border-dashed border-fg-subtle bg-fg/10 ${PREVIEW[spot]}`}
        />
      )}
    </>
  )
}

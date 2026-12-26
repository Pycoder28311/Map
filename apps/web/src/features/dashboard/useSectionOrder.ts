import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { snapshotBlocks } from './blockFlip'

const storageKey = (userId: string) => `map:dashboard-order:${userId}`
/** The sections' order the user chose, by page */
type Orders = Record<string, string[]>
/** How near the window's top or bottom (px) a dragged section scrolls the page, and how far a frame */
const EDGE = 90
const SCROLL = 14

function load(userId: string | undefined): Orders {
  if (!userId) return {}
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey(userId)) ?? '{}')
    return parsed && typeof parsed === 'object' ? (parsed as Orders) : {}
  } catch {
    return {}
  }
}

/** `ids` in the saved order; the ones it doesn't name keep their place after them */
export function ordered(ids: string[], saved: string[] = []) {
  return [...saved.filter((id) => ids.includes(id)), ...ids.filter((id) => !saved.includes(id))]
}

/** `ids` with `id` at the place of `to` */
export function moved(ids: string[], id: string, to: string) {
  const next = ids.filter((other) => other !== id)
  next.splice(ids.indexOf(to), 0, id)
  return next
}

/** The section (`[data-order]`) nearest the pointer */
function sectionAt(x: number, y: number) {
  let best: { id: string; distance: number } | null = null
  for (const el of document.querySelectorAll<HTMLElement>('[data-order]')) {
    const r = el.getBoundingClientRect()
    const distance = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom))
    if (!best || distance < best.distance) best = { id: el.dataset.order!, distance }
  }
  return best?.id ?? null
}

/**
 * The order of a page's sections, kept in this browser per user. A section is dragged by its handle (`handle`: the props of its
 * button) onto another one, whose place it takes; with the handle focused, the up and down arrows move it too.
 */
export function useSectionOrder(userId: string | undefined, page: string, ids: string[]) {
  const [state, setState] = useState(() => ({ userId, orders: load(userId) }))
  if (state.userId !== userId) setState({ userId, orders: load(userId) })
  const [drag, setDrag] = useState<{ id: string; over: string } | null>(null)
  const order = ordered(ids, state.orders[page])
  const stop = useRef<() => void>(undefined)
  useEffect(() => () => stop.current?.(), [])

  const move = (id: string, to: string) => {
    if (id === to) return
    snapshotBlocks()
    const orders = { ...state.orders, [page]: moved(order, id, to) }
    setState({ userId, orders })
    if (!userId) return
    try {
      localStorage.setItem(storageKey(userId), JSON.stringify(orders))
    } catch {
      // Storage full or blocked: kept until reload
    }
  }

  const start = (id: string) => (e: PointerEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    stop.current?.()
    const point = { x: e.clientX, y: e.clientY }
    let over = id
    let frame = 0
    const follow = () => {
      over = sectionAt(point.x, point.y) ?? id
      setDrag((d) => (d?.over === over && d.id === id ? d : { id, over }))
    }
    // Near the window's top or bottom the page scrolls
    let scroller: HTMLElement | null = e.currentTarget.parentElement
    while (scroller && !(scroller.scrollHeight > scroller.clientHeight && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement
    const scroll = () => {
      const by = point.y < EDGE ? -SCROLL : point.y > window.innerHeight - EDGE ? SCROLL : 0
      if (by) {
        ;(scroller ?? document.scrollingElement)?.scrollBy(0, by)
        follow()
      }
      frame = requestAnimationFrame(scroll)
    }
    const onMove = (ev: globalThis.PointerEvent) => {
      point.x = ev.clientX
      point.y = ev.clientY
      follow()
    }
    const end = () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('keydown', onKey)
      stop.current = undefined
      setDrag(null)
    }
    const onUp = () => {
      end()
      move(id, over)
    }
    const onKey = (ev: globalThis.KeyboardEvent) => {
      if (ev.key === 'Escape') end()
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', end)
    window.addEventListener('keydown', onKey)
    stop.current = end
    frame = requestAnimationFrame(scroll)
    setDrag({ id, over })
  }

  const handle = (id: string) => ({
    onPointerDown: start(id),
    onKeyDown: (e: KeyboardEvent) => {
      const to = order[order.indexOf(id) + (e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0)]
      if (!to || to === id) return
      e.preventDefault()
      move(id, to)
    },
  })

  return { order, drag, handle }
}

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { texts } from '../../../lib/texts'
import { hourglass, HOURGLASS_H, HOURGLASS_W } from './hourglass'
import { loadingStore, percentAfter } from './loadingStore'

/** A new drawing every … ms */
const FRAME = 60

/**
 * The app's one loading effect (main.tsx): an hourglass in pixel art in the middle of the screen, its dust falling as the percentage under
 * it grows. In front of everything, also of an open Modal (a popover is in the browser's top layer), and nothing under it is blocked.
 * What makes it show: Loading.tsx.
 */
export default function LoadingOverlay() {
  const phase = useSyncExternalStore(loadingStore.subscribe, loadingStore.phase)
  return phase === 'shown' || phase === 'done' ? <Hourglass done={phase === 'done'} /> : null
}

function Hourglass({ done }: { done: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [{ percent, frame }, setNow] = useState({ percent: 0, frame: 0 })

  useEffect(() => ref.current?.showPopover?.(), [])

  useEffect(() => {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const startedAt = Date.now()
    const timer = setInterval(
      () =>
        setNow((now) => ({
          // loaded: the rest of the dust falls at once, in a few frames
          percent: done ? (now.percent > 97 ? 100 : now.percent + (100 - now.percent) * 0.5) : percentAfter(Date.now() - startedAt),
          frame: still ? 0 : now.frame + 1,
        })),
      FRAME,
    )
    return () => clearInterval(timer)
  }, [done])

  const shown = Math.floor(percent)
  return (
    <div
      ref={ref}
      popover="manual"
      role="progressbar"
      aria-label={texts.common.loading}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={shown}
      data-done={done || undefined}
      className="loading-overlay"
    >
      <svg aria-hidden className="loading-hourglass" viewBox={`0 0 ${HOURGLASS_W} ${HOURGLASS_H}`} shapeRendering="crispEdges">
        {hourglass(percent, frame).map(({ fill, d }) => (
          <path key={fill} fill={fill} d={d} />
        ))}
      </svg>
      <span aria-hidden className="loading-percent">
        {shown}%
      </span>
    </div>
  )
}

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { texts } from '../../../lib/texts'
import { hourglass, HOURGLASS_H, HOURGLASS_W } from './hourglass'
import { loadingStore, percentAfter } from './loadingStore'

/** A new drawing every … ms */
const FRAME = 60

/**
 * The app's one loading effect (main.tsx): a loading page, an empty screen with an hourglass in pixel art in its middle, its dust falling as
 * the percentage under it grows. It covers everything, also an open Modal (a popover is in the browser's top layer).
 * What makes it show: Loading.tsx.
 */
export default function LoadingOverlay() {
  const phase = useSyncExternalStore(loadingStore.subscribe, loadingStore.phase)
  return phase === 'shown' ? <Hourglass /> : null
}

function Hourglass() {
  const ref = useRef<HTMLDivElement>(null)
  const [{ percent, frame }, setNow] = useState({ percent: 0, frame: 0 })

  useLayoutEffect(() => ref.current?.showPopover?.(), [])

  useEffect(() => {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const startedAt = Date.now()
    const timer = setInterval(
      () =>
        setNow((now) => ({
          percent: percentAfter(Date.now() - startedAt),
          frame: still ? 0 : now.frame + 1,
        })),
      FRAME,
    )
    return () => clearInterval(timer)
  }, [])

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

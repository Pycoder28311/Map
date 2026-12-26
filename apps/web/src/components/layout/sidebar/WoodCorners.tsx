import { PIXEL } from '../../../styles/pixelUnit'
import { FRAME } from '../../../features/dashboard/cards/mapFrame'

/** A corner's side and its arms' thickness (px) */
const SIDE = 6 * PIXEL
const ARM = 2 * PIXEL
const L = `polygon(0 0, 100% 0, 100% ${ARM}px, ${ARM}px ${ARM}px, ${ARM}px 100%, 0 100%)`
/** Where each corner is, and how the top left one is turned to fit it */
const CORNERS = [
  { top: 0, left: 0 },
  { top: 0, right: 0, transform: 'scaleX(-1)' },
  { bottom: 0, left: 0, transform: 'scaleY(-1)' },
  { bottom: 0, right: 0, transform: 'scale(-1)' },
] as const

/** Four wooden corner pieces over a box (which is `relative`): a light wood L, a dark pixel of shadow under it */
export default function WoodCorners() {
  return CORNERS.map((place, i) => (
    <span key={i} aria-hidden className="pointer-events-none absolute" style={{ ...place, width: SIDE, height: SIDE, filter: `drop-shadow(0 0 1px ${FRAME.outline})` }}>
      <span className="block size-full" style={{ clipPath: L, backgroundColor: FRAME.grainLight }} />
    </span>
  ))
}

import type { CSSProperties } from 'react'
import { pixelOutline } from '../../components/ui/pixel/paperSheet'
import { PIXEL } from '../../styles/pixelUnit'
import { FRAME } from '../dashboard/cards/mapFrame'

/** The tab's width and height (px) */
const TAB_W = 220
const TAB_H = 24
/** The front flap starts this far under the back's top edge, below the tab (px) */
const LIP = 10

/** A point of the clip path, `x` and `y` pixel-art pixels from the left or top; negative: from the right or bottom */
const at = (x: number, y: number) => {
  const side = (n: number) => (n < 0 || Object.is(n, -0) ? `calc(100% - ${-n * PIXEL}px)` : `${n * PIXEL}px`)
  return `${side(x)} ${side(y)}`
}

/** The folder's edge: corners cut in two steps, and a tab at the top left whose right side comes down in steps */
function folderShape(tabW: number, tabH: number) {
  const slope = Array.from({ length: tabH }, (_, i) => [at(tabW + i, i), at(tabW + i + 1, i)]).flat()
  const points = [
    at(0, 2), at(1, 2), at(1, 1), at(2, 1), at(2, 0),
    ...slope,
    at(tabW + tabH, tabH),
    at(-2, tabH), at(-2, tabH + 1), at(-1, tabH + 1), at(-1, tabH + 2), at(-0, tabH + 2),
    at(-0, -2), at(-1, -2), at(-1, -1), at(-2, -1), at(-2, -0),
    at(2, -0), at(2, -1), at(1, -1), at(1, -2), at(0, -2),
  ]
  return `polygon(${points.join(', ')})`
}

const SHAPE = folderShape(TAB_W / PIXEL, TAB_H / PIXEL)

/** Faint wood grain, a tile in the app's pixel */
const GRAIN = `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='46' height='28' shape-rendering='crispEdges'><path fill='%233e2c1d' d='M3 4h11v1h-11zM27 11h7v1h-7zM9 18h5v1h-5zM30 23h13v1h-13z'/><path fill='%23705038' d='M22 2h6v1h-6zM4 13h8v1h-8zM34 17h9v1h-9zM16 26h5v1h-5z'/></svg>") 0 0 / ${46 * PIXEL}px ${28 * PIXEL}px`

const BACK: CSSProperties = { clipPath: SHAPE, background: `${GRAIN}, ${FRAME.grainDark}`, imageRendering: 'pixelated', paddingTop: TAB_H + LIP }
const FRONT: CSSProperties = {
  background: `${GRAIN}, ${FRAME.woodAlt}`,
  imageRendering: 'pixelated',
  color: FRAME.paperLight,
  boxShadow: `0 -${PIXEL}px 0 ${FRAME.outline}, inset 0 ${PIXEL}px 0 ${FRAME.grainLight}, inset 0 -${2 * PIXEL}px 0 ${FRAME.joint}`,
}

/** A project's title on a wooden folder, as wide as the page: its tab behind, the title on its front flap */
export default function FolderBanner({ title }: { title: string }) {
  return (
    // (the outline follows the clipped shape, so a wrapper draws it)
    <div style={{ filter: `${pixelOutline(PIXEL, FRAME.outline)} drop-shadow(0 4px 0 rgb(0 0 0 / 0.5))` }}>
      <div style={BACK}>
        <div className="flex min-h-32 items-center justify-center px-6 py-6" style={FRONT}>
          <h1 className="min-w-0 text-center text-5xl font-semibold tracking-tight break-words [text-shadow:2px_2px_0_#000]">{title}</h1>
        </div>
      </div>
    </div>
  )
}

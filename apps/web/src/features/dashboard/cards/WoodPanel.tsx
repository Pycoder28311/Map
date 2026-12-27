import { PIXEL } from '../../../styles/pixelUnit'
import { FRAME } from './mapFrame'

/** One pixel of the panel (px) */
const U = PIXEL
/** The wood of a folder card's name plate (mapFrame.ts), darker */
const dark = (colour: string) => `color-mix(in srgb, ${colour} 62%, #000)`
/** The grain's tile (pixels): short streaks, darker and lighter, spread so that they do not line up when it repeats */
const GRAIN = { w: 64, h: 24 } as const
const STREAKS = [
  [3, 4, 9, FRAME.grainDark], [38, 2, 6, FRAME.grainLight], [21, 9, 12, FRAME.grainDark], [50, 11, 8, FRAME.grainDark],
  [8, 15, 5, FRAME.grainLight], [31, 18, 10, FRAME.grainDark], [55, 20, 5, FRAME.grainLight], [14, 21, 6, FRAME.grainDark],
] as const
const GRAIN_URL = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='${GRAIN.w}' height='${GRAIN.h}' shape-rendering='crispEdges'>${STREAKS.map(([x, y, w, fill]) => `<rect x='${x}' y='${y}' width='${w}' height='1' fill='${fill}' opacity='0.55'/>`).join('')}</svg>`,
)}")`

const BEVEL = `inset 0 ${U}px 0 ${dark(FRAME.grainLight)}, inset ${U}px 0 0 ${dark(FRAME.grainLight)}, inset 0 -${2 * U}px 0 ${dark(FRAME.joint)}, inset -${2 * U}px 0 0 ${dark(FRAME.joint)}`
/** The panel's wood as CSS variables, for blocks of it drawn by a stylesheet (styles/woodHeader.css) */
export const WOOD_VARS = {
  '--wood': dark(FRAME.wood),
  '--wood-grain': GRAIN_URL,
  '--wood-grain-size': `${GRAIN.w * U}px ${GRAIN.h * U}px`,
  '--wood-bevel': BEVEL,
}

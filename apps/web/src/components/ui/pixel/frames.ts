// The metal frames in pixel art, drawn in the app's pixel (styles/pixelUnit.ts): the Primary and Secondary buttons' (styles/buttons.css) and the
// Modal's, its title's and its close button's (styles/modalFrame.css). Each is a plate with its corners cut in steps, from the outside in: a dark
// outline, a band of metal (light in its upper half), a dark line, and on a button a faint light line on its panel. It is a square of
// 2 x slice + 1 px, used as a 9-slice border-image: its corners are drawn as they are and the line through its middle stretches, so
// whatever wears it keeps its size. Pure, but for applyPixelUnit.
import { PIXEL } from '../../../styles/pixelUnit'

const OUTLINE = '#050203'

// The frames are drawn a unit per px (a button's margin at the sides is 3px, not a whole number of pixels)

/** A corner's side (px): the shortest button is 32.5px high, a small one 28.5px; the Modal's close button 33px */
const BUTTON_SLICE = 16
const BUTTON_SLICE_SMALL = 14
const SLICE_MODAL = 15
/** The empty column at each side of a button (px) */
const BUTTON_MARGIN = 3
/** How many pixels each corner is cut by, in steps */
const CUT = 4

/** A plate as an SVG: `bands`, its colours from the outside in (for its upper or lower half), each one pixel of the app's wide */
function plate(slice: number, margin: number, bands: (upper: boolean) => (string | undefined)[]): string {
  const size = 2 * slice + 1
  let rects = ''
  for (let y = 0; y < size; y++) {
    let from = 0
    let last: string | undefined
    for (let x = 0; x <= size; x++) {
      const dx = Math.floor((Math.min(x, size - 1 - x) - margin) / PIXEL)
      const dy = Math.floor(Math.min(y, size - 1 - y) / PIXEL)
      // How deep in the plate it is: 0 on its outline, less than 0 outside
      const depth = Math.min(dx, dy, dx + dy - CUT)
      const fill = x < size && depth >= 0 ? bands(y < slice)[depth] : undefined
      if (fill === last) continue
      if (last) rects += `<rect x='${from}' y='${y}' width='${x - from}' height='1' fill='${last}'/>`
      from = x
      last = fill
    }
  }
  return `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 ${size} ${size}' shape-rendering='crispEdges'>${rects}</svg>`
}

/** From the outside in: the outline, the metal's lit edge and its face (upper half, lower half), a dark line, a faint light line. `thin`: no
 *  dark line (a small button's panel keeps its room) */
export function buttonPlate(slice: number, thin = false): string {
  const shine = 'rgba(255,255,255,0.14)'
  return plate(slice, BUTTON_MARGIN, (upper) => [OUTLINE, upper ? '#c2b5ac' : '#6b5a54', upper ? '#a89a91' : '#4d403c', ...(thin ? [] : [OUTLINE]), shine])
}

/** The Primary's: its band a pixel thinner (one row of metal). The panel inside it starts a pixel sooner, and the frame's cut corners then
 *  cover the panel's corner pixels: they look rounded. `thin` (a small one): no dark line */
export function primaryPlate(slice: number, thin = false): string {
  const shine = 'rgba(255,255,255,0.14)'
  return plate(slice, BUTTON_MARGIN, (upper) => [OUTLINE, upper ? '#c2b5ac' : '#6b5a54', ...(thin ? [] : [OUTLINE]), shine])
}

/** The Modal's: the outline, the light metal (lit from above), a dark line */
export function modalPlate(slice: number): string {
  return plate(slice, 0, (upper) => [OUTLINE, upper ? '#f4efe9' : '#b8aca8', upper ? '#e6dfd8' : '#a89c98', OUTLINE])
}

/** Sets the pixel and the frames as CSS variables. Once, before the first render */
export function applyPixelUnit(root: HTMLElement = document.documentElement) {
  const set = (name: string, value: string | number) => root.style.setProperty(name, String(value))
  const url = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
  set('--pixel-unit', `${PIXEL}px`)
  set('--btn-frame', url(buttonPlate(BUTTON_SLICE)))
  set('--btn-frame-slice', BUTTON_SLICE)
  set('--btn-frame-sm', url(buttonPlate(BUTTON_SLICE_SMALL, true)))
  set('--btn-frame-sm-slice', BUTTON_SLICE_SMALL)
  set('--btn-frame-primary', url(primaryPlate(BUTTON_SLICE)))
  set('--btn-frame-primary-sm', url(primaryPlate(BUTTON_SLICE_SMALL, true)))
  set('--modal-frame', url(modalPlate(SLICE_MODAL)))
  set('--modal-frame-slice', SLICE_MODAL)
}

// The metal frames in pixel art, drawn in the app's pixel (styles/pixelUnit.ts): the Primary and Secondary buttons' (styles/buttons.css) and the
// Modal's, its title's and its close button's (styles/modalFrame.css). Each is a plate with its corners cut in steps, from the outside in: a dark
// outline, a band of metal (light in its upper half), a dark line, and on a button a faint light line on its panel. It is a square of
// 2 x slice + 1 pixels, used as a 9-slice border-image: its corners are drawn as they are and the line through its middle stretches, so
// whatever wears it keeps its size. Pure, but for applyPixelUnit.
import { PIXEL, units } from '../../../styles/pixelUnit'

type Plate = {
  /** A corner's side (drawn pixels) */
  slice: number
  light: string
  dark: string
  /** An empty column at each side (a button's) */
  margin?: boolean
  /** Without the dark line inside the band: a small button's panel keeps its room */
  thin?: boolean
  /** The faint light line on the panel */
  shine?: string
}

const OUTLINE = '#050203'

/** A corner that fits twice in the height (px) of the shortest thing it is used on */
const sliceFor = (shortest: number) => Math.max(2, Math.floor(shortest / 2 / PIXEL))

/** The buttons' corners (the shortest button is 32.5px high, a small one 28.5px), and the Modal's (its close button is 33px) */
const SLICE = sliceFor(32.5)
const SLICE_SMALL = sliceFor(28.5)
const SLICE_MODAL = sliceFor(33)

/** A plate as an SVG */
export function plate({ slice, light, dark, margin = false, thin = false, shine }: Plate): string {
  const size = 2 * slice + 1
  // How far its corners are cut: 9px, and 4 pixels at the most, or the panel's corners would show outside the frame
  const cut = Math.min(units(9), 4, slice - 1)
  const colourAt = (x: number, y: number) => {
    const [dx, dy] = [Math.min(x, size - 1 - x) - (margin ? 1 : 0), Math.min(y, size - 1 - y)]
    // How deep in the plate it is: 0 on its outline, less than 0 outside
    const depth = Math.min(dx, dy, dx + dy - cut)
    if (depth === 0 || (depth === 2 && !thin)) return OUTLINE
    if (depth === 1) return y < slice ? light : dark
    return depth === (thin ? 2 : 3) ? shine : undefined
  }
  let rects = ''
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const fill = colourAt(x, y)
      if (fill) rects += `<rect x='${x}' y='${y}' width='1' height='1' fill='${fill}'/>`
    }
  return `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 ${size} ${size}' shape-rendering='crispEdges'>${rects}</svg>`
}

const BUTTON = { light: '#a89a91', dark: '#5f504b', shine: 'rgba(255,255,255,0.14)', margin: true }

/** Sets the pixel and the frames as CSS variables. Once, before the first render */
export function applyPixelUnit(root: HTMLElement = document.documentElement) {
  const set = (name: string, value: string | number) => root.style.setProperty(name, String(value))
  const url = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
  set('--pixel-unit', `${PIXEL}px`)
  set('--btn-frame', url(plate({ ...BUTTON, slice: SLICE })))
  set('--btn-frame-slice', SLICE)
  set('--btn-frame-sm', url(plate({ ...BUTTON, slice: SLICE_SMALL, thin: true })))
  set('--btn-frame-sm-slice', SLICE_SMALL)
  set('--modal-frame', url(plate({ slice: SLICE_MODAL, light: '#e6dfd8', dark: '#a89c98' })))
  set('--modal-frame-slice', SLICE_MODAL)
}

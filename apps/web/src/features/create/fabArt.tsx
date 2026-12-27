import PixelRects from '../dashboard/cards/PixelRects'
import { PIXEL } from '../../styles/pixelUnit'

/** The floating Create button, drawn in pixels: a gold square with stepped corners in a dark outline, lit along its top and left, deep
 *  along its bottom and right, a thick dark + in its middle. SIZE pixels each way, in the app's pixel (styles/pixelUnit.ts) */
export const FAB_PIXELS = 31
const OUTLINE = '#2a1c06'
const FACE = '#e8b84a'
const LIGHT = '#ffe28f'
const DEEP = '#9a6f22'
const PLUS = '#2a2a2a'

const ART: [x: number, y: number, w: number, h: number, fill: string][] = [
  // the outline, its corners cut in three steps
  [3, 0, 25, 1, OUTLINE],
  [3, 30, 25, 1, OUTLINE],
  [0, 3, 1, 25, OUTLINE],
  [30, 3, 1, 25, OUTLINE],
  // the face and its bevels
  [3, 1, 25, 29, FACE],
  [2, 2, 27, 27, FACE],
  [1, 3, 29, 25, FACE],
  [3, 1, 25, 2, LIGHT],
  [1, 3, 2, 22, LIGHT],
  [28, 3, 2, 24, DEEP],
  [1, 25, 29, 3, DEEP],
  [2, 28, 27, 1, DEEP],
  [3, 29, 25, 1, DEEP],
  // the steps between the outline's sides
  ...[[1, 1], [28, 1], [1, 28], [28, 28]].flatMap(([x, y]): [number, number, number, number, string][] => [
    [x === 1 ? 2 : x, y, 1, 1, OUTLINE],
    [x === 1 ? 1 : 29, y === 1 ? 2 : y, 1, 1, OUTLINE],
  ]),
]

type Rects = [x: number, y: number, w: number, h: number, fill: string][]

const PLUS_ART: Rects = [
  // the +, three pixels thick, in the middle of the face (above its deep bottom), a light edge under its arms
  [14, 8, 3, 13, PLUS],
  [9, 13, 13, 3, PLUS],
  [9, 16, 5, 1, LIGHT],
  [17, 16, 5, 1, LIGHT],
  [14, 21, 3, 1, LIGHT],
]

/** The square's face as a frame that stretches: its corners and bevels kept (top, right and left 4 pixels, bottom 6), its middle drawn out */
const FACE_URL = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='${FAB_PIXELS}' height='${FAB_PIXELS}' shape-rendering='crispEdges'>${ART.map(([x, y, w, h, fill]) => `<rect x='${x}' y='${y}' width='${w}' height='${h}' fill='${fill}'/>`).join('')}</svg>`,
)}")`
const SLICE = [4, 4, 6, 4]

/** The button as drawn: the gold face, as wide as what is in it; its word, then the + in its own square at the right end. The word opens and
 *  closes smoothly (styles/buttons.css, .fab-word), the face with it */
export default function FabArt() {
  return (
    <span className="ui-fab-art relative flex h-full shrink-0">
      <span
        aria-hidden
        className="absolute inset-0 [image-rendering:pixelated]"
        style={{ borderStyle: 'solid', borderColor: 'transparent', borderWidth: SLICE.map((n) => `${n * PIXEL}px`).join(' '), borderImage: `${FACE_URL} ${SLICE.join(' ')} fill stretch` }}
      />
      <span aria-hidden className="fab-word relative">
        Create
      </span>
      <span className="relative h-full w-(--fab) shrink-0">
        <PixelRects rects={PLUS_ART} width={FAB_PIXELS} height={FAB_PIXELS} className="size-full" />
      </span>
    </span>
  )
}

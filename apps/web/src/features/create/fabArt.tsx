import PixelRects from '../dashboard/cards/PixelRects'

/** The floating Create button, drawn in pixels: a gold square with stepped corners in a dark outline, lit along its top and left, deep
 *  along its bottom and right, a dark + in its middle. SIZE pixels each way, in the app's pixel (styles/pixelUnit.ts) */
export const FAB_PIXELS = 21
const OUTLINE = '#2a1c06'
const FACE = '#e8b84a'
const LIGHT = '#ffe28f'
const DEEP = '#9a6f22'
const PLUS = '#2a2a2a'

const ART: [x: number, y: number, w: number, h: number, fill: string][] = [
  // the outline, its corners cut in two steps
  [2, 0, 17, 1, OUTLINE],
  [2, 20, 17, 1, OUTLINE],
  [0, 2, 1, 17, OUTLINE],
  [20, 2, 1, 17, OUTLINE],
  [1, 1, 1, 1, OUTLINE],
  [19, 1, 1, 1, OUTLINE],
  [1, 19, 1, 1, OUTLINE],
  [19, 19, 1, 1, OUTLINE],
  // the face and its bevels
  [2, 1, 17, 19, FACE],
  [1, 2, 19, 17, FACE],
  [2, 1, 17, 1, LIGHT],
  [1, 2, 1, 15, LIGHT],
  [19, 2, 1, 16, DEEP],
  [1, 17, 19, 2, DEEP],
  [2, 19, 17, 1, DEEP],
  // the +, a pixel thick, a light edge under its arms
  [10, 5, 1, 11, PLUS],
  [5, 10, 11, 1, PLUS],
  [5, 11, 5, 1, LIGHT],
  [11, 11, 5, 1, LIGHT],
  [10, 16, 1, 1, LIGHT],
]

export default function FabArt() {
  return <PixelRects rects={ART} width={FAB_PIXELS} height={FAB_PIXELS} className="ui-fab-art size-full" />
}

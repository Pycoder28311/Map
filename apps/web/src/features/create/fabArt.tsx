import PixelRects from '../dashboard/cards/PixelRects'

/** The floating Create button, drawn in pixels: a gold square with stepped corners in a dark outline, lit along its top and left, deep
 *  along its bottom and right, a dark + in its middle. SIZE pixels each way, in the app's pixel (styles/pixelUnit.ts) */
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
  // the +, a pixel thick, a light edge under its arms
  [15, 7, 1, 17, PLUS],
  [7, 15, 17, 1, PLUS],
  [7, 16, 8, 1, LIGHT],
  [16, 16, 8, 1, LIGHT],
  [15, 24, 1, 1, LIGHT],
]

export default function FabArt() {
  return <PixelRects rects={ART} width={FAB_PIXELS} height={FAB_PIXELS} className="ui-fab-art size-full" />
}

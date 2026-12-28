import type { CSSProperties } from 'react'
import IconButton from '../../../components/ui/buttons/IconButton'
import { EnlargeIcon } from '../../../components/ui/icons/icons'
import TreeMenu from '../../../components/ui/tree/TreeMenu'
import type { TreeMenuGroup } from '../../../components/ui/tree/types'
import { PIXEL, scaled as s, units } from '../../../styles/pixelUnit'
import { noteSheet } from '../../../components/ui/pixel/paperSheet'
import { CARD_H, CARD_W } from './cardStyles'
import { BOOK, BOOK_H, BOOK_W } from './book'
import { FOLDER_H, FOLDER_W } from './folderArt'
import { FRAME, FRAME_H, FRAME_W, FRAME_BORDER, PLATE, woodPlate } from './mapFrame'
import PixelRects from './PixelRects'

type Rect = [x: number, y: number, w: number, h: number, fill: string]
export type CardLook = 'plain' | 'image' | 'map' | 'folder'

/**
 * A card's ⋯ drawn as a part of its object, at its top right: a book's brass clasp (grown out of its corner), a folder's second tab, a
 * wooden plate on a map's paper, three dots of ink at a note's corner (the paper folds under them, cardFaces.tsx). The part always shows, its
 * three dots quiet (`quiet`); they light up (`bright`) with the pointer on the card, and always on a touch screen. `at`: where it is on the
 * card's drawing and how big, in that drawing's pixels (`grid`); the whole of it is the button. The dots are drawn in `currentColor`
 */
type Fitting = {
  grid: [w: number, h: number]; at: [x: number, y: number, w: number, h: number]; art: Rect[]; quiet: string; bright: string; /** Drawn over the hover background (a map's dots) */ over?: Rect[]
}

/** The clasp's side, its dark edge included: 33.75px, as near as whole pixels go */
const CLASP = s(9)
/** A map's buttons: square plates of the frame's wood on its paper, in its opening's top right corner: a pixel from the frame, and a pixel between them.
 *  A folder's ⋯ is the same plate, at its top right */
const PLATE_X = FRAME_W - FRAME_BORDER - PLATE - 1
const PLATE_Y = FRAME_BORDER + 1
/** The middle pixel of a plate's face (its shade along the bottom and right is two pixels thick) */
const FACE = Math.floor(PLATE / 2) - 1
const SHEET = noteSheet()
const PAPER_INK = noteSheet(FRAME.paper).fg
/** The note's corner while folded down (36px; cardFaces.tsx folds the sheet by it) */
export const NOTE_FOLD = units(36)
/** A note's dots: as far from the card's top as they are from its right edge (all of them on the corner once it is folded down) */
const NOTE_DOTS_Y = NOTE_FOLD - 9

/** Every card's ⋯: three dots of two pixels, two pixels apart, a dark one under each (as the headers': icons/PixelMoreIcon.tsx), from (x, y) */
const dots = (x: number, y: number) => [0, 4, 8].flatMap((d): Rect[] => [[x + d, y, 2, 2, 'currentColor'], [x + d, y + 2, 2, 1, FRAME.outline]])
const PLATE_DOTS = dots(FACE - 4, FACE)

const FITTINGS: Record<CardLook, Fitting> = {
  image: {
    grid: [BOOK_W, BOOK_H],
    at: [BOOK_W - 1 - CLASP, 1, CLASP, CLASP],
    quiet: '#33220a',
    bright: '#fff6dc',
    art: [
      // its dark edge on the cover, then the brass: lit along its top and right, deep along its left and bottom. A pixel missing at each corner
      [0, 1, 1, CLASP - 3, BOOK.outline],
      [1, CLASP - 2, 1, 1, BOOK.outline],
      [2, CLASP - 1, CLASP - 3, 1, BOOK.outline],
      [2, 0, CLASP - 3, CLASP - 1, BOOK.gold],
      [1, 1, 1, CLASP - 3, BOOK.gold],
      [CLASP - 1, 1, 1, CLASP - 3, BOOK.gold],
      [1, 1, 1, CLASP - 3, BOOK.goldDeep],
      [2, CLASP - 2, CLASP - 3, 1, BOOK.goldDeep],
      [2, 0, CLASP - 3, 1, BOOK.goldLight],
      [CLASP - 1, 1, 1, CLASP - 3, BOOK.goldLight],
      // the top corners' missing pixels dark, as the outline round the book (its cover under them is the same gold)
      [1, 0, 1, 1, BOOK.outline],
      [CLASP - 1, 0, 1, 1, BOOK.outline],
      // engraved in the middle of the brass
      ...dots(Math.floor(CLASP / 2) - 4, Math.floor(CLASP / 2) - 2),
    ],
  },
  folder: {
    grid: [FOLDER_W, FOLDER_H],
    // right of its zoom button
    at: [FOLDER_W - PLATE, 0, PLATE, PLATE],
    quiet: FRAME.paperLight,
    bright: '#fff3d6',
    art: [...woodPlate(), ...PLATE_DOTS],
  },
  map: {
    grid: [FRAME_W, FRAME_H],
    at: [PLATE_X, PLATE_Y, PLATE, PLATE],
    // no plate: only its dots, in ink on the map's paper
    quiet: PAPER_INK,
    bright: PAPER_INK,
    art: [],
    over: PLATE_DOTS,
  },
  plain: {
    grid: [units(CARD_W), units(CARD_H)],
    at: [units(CARD_W) - NOTE_FOLD, 0, NOTE_FOLD, NOTE_FOLD],
    // always the same, in the sheet's ink: only the paper moves
    quiet: SHEET.fg,
    bright: SHEET.fg,
    art: dots(0, NOTE_DOTS_Y),
  },
}

const LIT = 'group-hover/card:text-(color:--lit) group-has-[:focus-visible]/card:text-(color:--lit) has-[:popover-open]:text-(color:--lit) [@media(hover:none)]:text-(color:--lit)'
/** A wooden plate goes down a pixel while pressed */
const PRESSED = 'active:translate-y-(--pixel-unit) has-[:popover-open]:translate-none'
/** The ⋯'s own dots are not drawn (the part has its own), nor its hover background */
const BARE_TRIGGER = '[&>span>button]:!bg-transparent [&>span>button]:!bg-none [&>span>button]:!shadow-none [&>span>button>svg]:opacity-0'

/** Goes in a card's `marks`: a click on it does not open the card. Its menu is the Dashboard's dropdown (TreeMenu `drop`), under the ⋯ */
export default function CardMenu({ look, title, groups, oldPaper }: { look: CardLook; title: string; groups: TreeMenuGroup[]; /** A note's card is on old paper: its dots in that ink */ oldPaper?: boolean }) {
  const { grid, at, art, over, ...inks } = FITTINGS[look]
  const quiet = oldPaper ? PAPER_INK : inks.quiet
  const bright = oldPaper ? PAPER_INK : inks.bright
  const book = look === 'image'
  const note = look === 'plain' // (a note's card is short: its ⋯ is placed in pixels, not in parts of the card)
  const [x, y, w, h] = at
  const place: CSSProperties = { left: `${(x / grid[0]) * 100}%`, top: `${(y / grid[1]) * 100}%`, width: `${(w / grid[0]) * 100}%`, height: `${(h / grid[1]) * 100}%`, ...(note && oldPaper ? { top: y * PIXEL, height: h * PIXEL } : {}) }
  return (
    <div
      onClick={(e) => e.stopPropagation()}
      // A book's rises with the book
      className={`absolute z-10 ${book ? 'transition-transform duration-200 ease-out group-hover/card:-translate-y-[3px] group-has-[:popover-open]/card:-translate-y-[3px] motion-reduce:transition-none' : ''}`}
      style={place}
    >
      <div
        className={`group/fit relative size-full text-(color:--quiet) transition-[filter,color] duration-150 ease-out motion-reduce:transition-none ${LIT} ${BARE_TRIGGER} ${note || look === 'map' ? '' : 'hover:brightness-125'} ${look === 'map' || look === 'folder' ? PRESSED : ''}`}
        style={{ '--quiet': quiet, '--lit': bright } as CSSProperties}
      >
        {/* a note's dots have no part of their own: their background while pointed at, round them */}
        {note && <span aria-hidden className="dots-bg pointer-events-none absolute -left-1 top-1.5 -z-10 size-7" />}
        <PixelRects rects={art} width={w} height={h} className="overflow-visible" />
        {over && (
          <>
            {/* pointed at, a faint square behind them (styles/buttons.css) */}
            <span aria-hidden className="dots-bg pointer-events-none absolute inset-0 opacity-0" />
            <PixelRects rects={over} width={w} height={h} className="pointer-events-none absolute inset-0 overflow-visible" />
          </>
        )}
        <TreeMenu label={`More: ${title}`} groups={groups} bg="none" fill drop />
      </div>
    </div>
  )
}

/** A map's or a folder's zoom button, a wooden plate beside its ⋯: two arrows pointing apart, corner to corner, in pixels (drawn in an
 *  11 x 11 box from the plate's third pixel) */
const ZOOM: Rect[] = [
  ...woodPlate(),
  ...([[6, 0, 5, 2], [9, 0, 2, 5], [0, 9, 5, 2], [0, 6, 2, 5], ...Array.from({ length: 8 }, (_, i) => [i + 1, 8 - i, 2, 1] as const)] as const).map(
    ([x, y, w, h]): Rect => [x + 3, y + 3, w, h, 'currentColor'],
  ),
]
/** Left of the ⋯, a pixel between them */
const ZOOM_AT = {
  map: { x: PLATE_X - PLATE - 1, y: PLATE_Y, grid: [FRAME_W, FRAME_H] },
  folder: { x: FOLDER_W - 2 * PLATE - 1, y: 0, grid: [FOLDER_W, FOLDER_H] },
}
export function ZoomButton({ title, onZoom, look = 'map' }: { title: string; onZoom: () => void; look?: keyof typeof ZOOM_AT }) {
  const { quiet, bright } = FITTINGS[look]
  const { x, y, grid } = ZOOM_AT[look]
  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`absolute z-10 text-(color:--quiet) transition-[filter,color] duration-150 ease-out hover:brightness-125 has-[:focus-visible]:brightness-125 motion-reduce:transition-none ${LIT} ${PRESSED}`}
      style={{ left: `${(x / grid[0]) * 100}%`, top: `${(y / grid[1]) * 100}%`, width: `${(PLATE / grid[0]) * 100}%`, height: `${(PLATE / grid[1]) * 100}%`, '--quiet': quiet, '--lit': bright } as CSSProperties}
    >
      <PixelRects rects={ZOOM} width={PLATE} height={PLATE} className="overflow-visible" />
      <IconButton icon={EnlargeIcon} label={`Zoom: ${title}`} onClick={onZoom} className="absolute inset-0 size-full opacity-0" />
    </div>
  )
}

/** A pinned card's sign: a red pushpin at its top (not a button: Pin / Unpin is in the ⋯) */
const PIN_W = s(6)
const HEAD = s(3)
const PIN_H = HEAD + 3 + s(2)
const SHAFT = Math.floor(PIN_W / 2) - 1
const PIN: Rect[] = [
  // its head, the corners cut in two steps
  [2, 0, PIN_W - 4, 1, '#0d0806'],
  [1, 1, PIN_W - 2, HEAD, '#0d0806'],
  [0, 2, PIN_W, HEAD - 2, '#0d0806'],
  [2, HEAD + 1, PIN_W - 4, 1, '#0d0806'],
  [2, 1, PIN_W - 4, HEAD, '#9a2a2c'],
  [1, 2, PIN_W - 2, HEAD - 2, '#9a2a2c'],
  [2, 2, 3, 2, '#d8625a'],
  [3, 1, 2, 1, '#d8625a'],
  [2, HEAD, PIN_W - 4, 1, '#70161f'],
  [PIN_W - 3, 2, 1, HEAD - 2, '#70161f'],
  [SHAFT, HEAD + 2, 2, s(2), '#9b9994'],
  [SHAFT + 2, HEAD + 2, 1, s(2), '#494642'],
]
export function PinMark({ look }: { look: CardLook }) {
  return (
    <span
      role="img"
      aria-label="Pinned"
      title="Pinned"
      className={`absolute -top-1.5 z-10 -translate-x-1/2 ${look === 'image' ? 'transition-transform duration-200 ease-out group-hover/card:-translate-y-[3px] group-has-[:popover-open]/card:-translate-y-[3px] motion-reduce:transition-none' : ''}`}
      // (a folder's is on its body, right of the tab with its name)
      style={{ width: PIN_W * PIXEL, height: PIN_H * PIXEL, left: look === 'folder' ? '66%' : '50%', ...(look === 'folder' ? { top: '16%' } : {}) }}
    >
      <PixelRects rects={PIN} width={PIN_W} height={PIN_H} />
    </span>
  )
}

import type { CSSProperties } from 'react'
import IconButton from '../../../components/ui/buttons/IconButton'
import { CloseIcon, EnlargeIcon } from '../../../components/ui/icons/icons'
import TreeMenu, { type Panel } from '../../../components/ui/tree/TreeMenu'
import type { TreeMenuGroup } from '../../../components/ui/tree/types'
import { PIXEL, scaled as s, units } from '../../../styles/pixelUnit'
import { noteSheet, paperOutline, pixelOutline } from '../../../components/ui/pixel/paperSheet'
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
  /** The middle one of its three dots, in `at`'s pixels, and where its open menu starts from `at`'s corner */
  dot: [x: number, y: number]
  menu: [x: number, y: number]
  grid: [w: number, h: number]; at: [x: number, y: number, w: number, h: number]; art: Rect[]; quiet: string; bright: string
  /** The open menu's colours */
  panel: { face: string; light: string; deep: string; outline: string; ink: string }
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
/** A note's dots: as far from the card's top as they are from its right edge */
const NOTE_DOTS_Y = NOTE_FOLD - 10

/** How far in from its right edge a note folds with its menu open (pixels): half of it. The menu lies there, a pixel past the card's edges, over the sheet's outline */
const FOLDED = Math.round(units(CARD_W) / 2)
/** A book's, a folder's and a map's open menu is wood, the map frame's (mapFrame.ts) */
const WOOD = {
  face: FRAME.woodAlt,
  light: FRAME.grainLight,
  deep: FRAME.grainDark,
  outline: FRAME.outline,
  ink: FRAME.paperLight,
}
/** A note's is in the "Take a note…" brown, like the floating Create's modal */
const BROWN = {
  face: 'var(--brown-paper)',
  light: 'color-mix(in srgb, var(--brown-paper) 78%, #fff)',
  deep: 'color-mix(in srgb, var(--brown-paper) 65%, #000)',
  outline: 'color-mix(in srgb, var(--brown-paper) 30%, #000)',
  ink: '#ede3cc',
}
const PLATE_DOTS = [-3, 0, 3].map((d) => FACE + d).flatMap((x): Rect[] => [[x, FACE, 2, 2, 'currentColor'], [x, FACE + 2, 2, 1, FRAME.outline]])

const FITTINGS: Record<CardLook, Fitting> = {
  image: {
    panel: WOOD,
    dot: [CLASP / 2, 6],
    menu: [0, -1],
    grid: [BOOK_W, BOOK_H],
    at: [BOOK_W - 1 - CLASP, 1, CLASP, CLASP],
    quiet: '#33220a',
    bright: '#fff6dc',
    art: [
      // its dark edge on the cover, then the brass: lit along its top and right, deep along its left and bottom
      [0, 0, 1, CLASP - 1, BOOK.outline],
      [1, CLASP - 1, CLASP - 1, 1, BOOK.outline],
      [1, 0, CLASP - 1, CLASP - 1, BOOK.gold],
      [1, 1, 1, CLASP - 2, BOOK.goldDeep],
      [1, CLASP - 2, CLASP - 1, 1, BOOK.goldDeep],
      [1, 0, CLASP - 1, 1, BOOK.goldLight],
      [CLASP - 1, 0, 1, CLASP - 2, BOOK.goldLight],
    ],
  },
  folder: {
    panel: WOOD,
    dot: [FACE, FACE],
    menu: [0, 0],
    grid: [FOLDER_W, FOLDER_H],
    // right of its zoom button
    at: [FOLDER_W - PLATE, 0, PLATE, PLATE],
    quiet: FRAME.paperLight,
    bright: '#fff3d6',
    art: [...woodPlate(), ...PLATE_DOTS],
  },
  map: {
    panel: WOOD,
    dot: [FACE, FACE],
    menu: [0, 0],
    grid: [FRAME_W, FRAME_H],
    at: [PLATE_X, PLATE_Y, PLATE, PLATE],
    quiet: FRAME.paperLight,
    bright: '#fff3d6',
    art: [...woodPlate(), ...PLATE_DOTS],
  },
  plain: {
    panel: BROWN,
    dot: [5, NOTE_DOTS_Y],
    menu: [NOTE_FOLD - FOLDED, -1],
    grid: [units(CARD_W), units(CARD_H)],
    at: [units(CARD_W) - NOTE_FOLD, 0, NOTE_FOLD, NOTE_FOLD],
    // always the same, in the sheet's ink: only the paper moves
    quiet: SHEET.fg,
    bright: SHEET.fg,
    art: [2, 5, 8].map((x): Rect => [x, NOTE_DOTS_Y, 2, 2, 'currentColor']),
  },
}

/**
 * A book's ⋯, engraved in its clasp: nine pixels (placed as on a clasp of 9 pixels, moved to the middle of a bigger one), each listed with the x of the dot it sits in while closed (y 3) and its place in the ✕ it
 * spreads into while the menu is open. Drawn in the middle of the brass, each with a light line under it
 */
const CROSS: [dot: number, x: number, y: number][] = [
  [2.5, 2.5, 1], [2.5, 3.5, 2], [2.5, 2.5, 5], [2.5, 3.5, 4],
  [4.5, 4.5, 3],
  [6.5, 6.5, 1], [6.5, 5.5, 2], [6.5, 6.5, 5], [6.5, 5.5, 4],
]
const MOVES = 'translate-x-(--dx) translate-y-(--dy) transition-[translate] duration-250 ease-out group-has-[:popover-open]/fit:translate-none motion-reduce:transition-none'

function DotsCross() {
  return (
    <svg aria-hidden viewBox={`0 0 ${CLASP} ${CLASP}`} shapeRendering="crispEdges" className="pointer-events-none absolute inset-0 size-full overflow-visible">
      {/* all the light lines first, so no pixel lies under its neighbour's */}
      {/* (the cross is placed in a 9 x 9 grid of one and a half of the drawing's pixels each) */}
      <g transform="translate(2 2) scale(1.5)">
      {[1, 0].map((under) =>
        CROSS.map(([dot, x, y]) => (
          <rect key={`${under}:${x}:${y}`} x={x} y={y + under} width={1} height={1} className={MOVES} style={{ fill: under ? BOOK.goldLight : 'currentColor', '--dx': `${dot - x}px`, '--dy': `${3 - y}px` } as CSSProperties} />
        )),
      )}
      </g>
    </svg>
  )
}

/** The open menus' width */
const MENU_W = units(162) * PIXEL
/** The half that folds in over the rest: the sheet's back, its crease (at its right) straight, its other edges worn. Drawn mirrored */
const FLAP_LOOK: CSSProperties = {
  clipPath: paperOutline({ px: PIXEL, fold: 0, seed: 5, across: 5, down: 28, straightLeft: true }),
  backgroundColor: SHEET.fold,
  backgroundImage: `linear-gradient(to right, rgb(255 255 255 / 0.12) 0 ${PIXEL}px, transparent 0 ${2 * PIXEL}px, rgb(0 0 0 / 0.28), transparent 70%)`,
}
const NOTE_FLAP = (
  <span aria-hidden className="ui-paper-flap" style={{ filter: `${pixelOutline(PIXEL, SHEET.border)} drop-shadow(-6px 0 5px rgb(0 0 0 / 0.35))` }}>
    <span className="block size-full -scale-x-100" style={FLAP_LOOK} />
  </span>
)

const LIT = 'group-hover/card:text-(color:--lit) group-has-[:focus-visible]/card:text-(color:--lit) has-[:popover-open]:text-(color:--lit) [@media(hover:none)]:text-(color:--lit)'
/** A wooden plate goes down a pixel while pressed */
const PRESSED = 'active:translate-y-(--pixel-unit) has-[:popover-open]:translate-none'
/** The ⋯'s own dots are not drawn (the part has its own), nor its hover background */
const BARE_TRIGGER = '[&>span>button]:!bg-transparent [&>span>button]:!bg-none [&>span>button]:!shadow-none [&>span>button>svg]:opacity-0'

/**
 * Goes in a card's `marks`: a click on it does not open the card. Its menu is a panel as tall as the card, its left end over the ⋯ (whose dots become its ✕,
 * Cancel), in wood (a note's in brown). A note's lies under the note: its right half folds in over the left one and uncovers it
 */
export default function CardMenu({ look, title, groups, oldPaper, closed }: { look: CardLook; title: string; groups: TreeMenuGroup[]; /** A note's card is on old paper: its dots in that ink */ oldPaper?: boolean; /** A short note card (its section is closed): its menu shows at once, without the paper folding in */ closed?: boolean }) {
  const { grid, at, art, dot, menu, panel: colours, ...inks } = FITTINGS[look]
  const quiet = oldPaper ? PAPER_INK : inks.quiet
  const bright = oldPaper ? PAPER_INK : inks.bright
  const book = look === 'image'
  const note = look === 'plain'
  const [x, y, w, h] = at
  const place: CSSProperties = { left: `${(x / grid[0]) * 100}%`, top: `${(y / grid[1]) * 100}%`, width: `${(w / grid[0]) * 100}%`, height: `${(h / grid[1]) * 100}%`, ...(closed ? { top: y * PIXEL, height: h * PIXEL } : {}) }
  // The dots' place in the panel: its icons are in a column centred on them, its first row's middle is theirs
  const [cx, cy] = [dot[0] - menu[0], dot[1] - menu[1]]
  const panel: Panel = {
    x: menu[0] * PIXEL,
    y: menu[1] * PIXEL,
    width: note ? (FOLDED + 1) * PIXEL : MENU_W,
    height: (grid[1] - y - menu[1] + (note ? 1 : 0)) * PIXEL,
    // (a note's ✕ is at the right, where its dots are)
    column: note ? units(39) * PIXEL : (2 * cx + 1) * PIXEL,
    head: (2 * cy + 1) * PIXEL,
    cross: <CloseIcon aria-hidden />,
    // a note's Cancel folds it back out before the menu goes
    closeMs: note && !closed ? 360 : undefined,
    className: note ? `ui-panel-paper ${closed ? 'ui-panel-still' : ''}` : 'ui-panel-plate',
    backdrop: note && !closed ? NOTE_FLAP : undefined,
    colours,
  }
  return (
    <div
      onClick={(e) => e.stopPropagation()}
      // A book's rises with the book
      className={`absolute z-10 ${book ? 'transition-transform duration-200 ease-out group-hover/card:-translate-y-[3px] group-has-[:popover-open]/card:-translate-y-[3px] motion-reduce:transition-none' : ''}`}
      style={place}
    >
      <div
        className={`group/fit relative size-full text-(color:--quiet) transition-[filter,color] duration-150 ease-out motion-reduce:transition-none ${LIT} ${BARE_TRIGGER} ${note ? '' : 'hover:brightness-125'} ${look === 'map' || look === 'folder' ? PRESSED : ''}`}
        style={{ '--quiet': quiet, '--lit': bright } as CSSProperties}
      >
        {/* a note's dots have no part of their own: their background while pointed at, round them */}
        {note && <span aria-hidden className="note-dots-bg pointer-events-none absolute left-0 top-1.5 size-6" style={{ '--chip': oldPaper ? FRAME.paper : SHEET.fold } as CSSProperties} />}
        <PixelRects rects={art} width={w} height={h} className="relative overflow-visible" />
        {book && <DotsCross />}
        <TreeMenu label={`More: ${title}`} groups={groups} bg="none" fill panel={panel} />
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

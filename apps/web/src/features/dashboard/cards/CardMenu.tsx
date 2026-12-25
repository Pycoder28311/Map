import type { CSSProperties } from 'react'
import TreeMenu from '../../../components/ui/tree/TreeMenu'
import type { TreeMenuGroup } from '../../../components/ui/tree/types'
import { PIXEL, scaled as s, units } from '../../../styles/pixelUnit'
import { BOOK, BOOK_H, BOOK_W } from './book'
import { BODY_TOP, FOLDER, FOLDER_SIZE } from './folderArt'
import { FRAME, FRAME_SIZE, OVERHANG, WOOD } from './mapFrame'
import PixelRects from './PixelRects'

type Rect = [x: number, y: number, w: number, h: number, fill: string]
export type CardLook = 'plain' | 'image' | 'map' | 'folder'

/**
 * A card's ⋯ drawn as a part of its object, at its top right: a book's brass clasp (grown out of its corner), a folder's second tab, three
 * nails in a map's top plank, the words under a note's folded corner (the fold itself opens in cardFaces.tsx). The part always shows, its
 * three dots quiet (`quiet`); they light up (`bright`) with the pointer on the card, and always on a touch screen. `at`: where it is on the
 * card's drawing and how big, in that drawing's pixels (`grid`); the whole of it is the button. The dots are drawn in `currentColor`
 */
type Fitting = { grid: [w: number, h: number]; at: [x: number, y: number, w: number, h: number]; art: Rect[]; quiet: string; bright: string }

/** The clasp's side, its dark edge included: 33.75px, as near as whole pixels go */
const CLASP = s(9)
/** The folder's second tab: an odd width, so its three dots sit in its middle */
const TAB = { w: s(13) | 1, h: BODY_TOP + 3 }
const TAB_DOTS = [-2, 0, 2].map((d) => (TAB.w - 1) / 2 + d)
/** Three nails as wide as the plank's wood, two pixels between them and one at each end */
const NAILS_W = 3 * WOOD + 6
/** The note's corner while folded down (36px; cardFaces.tsx folds the sheet by it) */
export const NOTE_FOLD = units(36)

const FITTINGS: Record<CardLook, Fitting> = {
  image: {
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
    grid: [FOLDER_SIZE, FOLDER_SIZE],
    at: [FOLDER_SIZE - s(3) - TAB.w, 0, TAB.w, TAB.h],
    quiet: '#a58c67',
    bright: '#fff3d6',
    art: [
      // the outline round its top and sides, open at the bottom: it is one piece with the folder's body
      [1, 0, TAB.w - 2, 1, FOLDER.outline],
      [0, 1, 1, BODY_TOP, FOLDER.outline],
      [TAB.w - 1, 1, 1, BODY_TOP, FOLDER.outline],
      [1, 1, TAB.w - 2, TAB.h - 1, FOLDER.wood],
      [1, 1, TAB.w - 2, 2, FOLDER.lit],
      [2, s(4), s(4), 1, FOLDER.grainDark],
      [s(7), s(7), s(4), 1, FOLDER.grainDark],
      ...TAB_DOTS.flatMap((x): Rect[] => [[x, s(5), 1, 1, 'currentColor'], [x, s(5) + 1, 1, 1, FOLDER.outline]]),
    ],
  },
  map: {
    grid: [FRAME_SIZE, FRAME_SIZE],
    at: [FRAME_SIZE - s(9) - NAILS_W, 0, NAILS_W, s(9)],
    quiet: FRAME.nailLight,
    bright: '#ffe9b0',
    // nails as the crossings' (mapFrame.ts), their light the dots' colour
    art: [0, 1, 2].map((i) => 1 + i * (WOOD + 2)).flatMap((x): Rect[] => [
      [x, OVERHANG + 1, WOOD, WOOD, 'currentColor'],
      [x + 1, OVERHANG + WOOD, WOOD - 1, 1, FRAME.nail],
      [x + WOOD - 1, OVERHANG + 2, 1, WOOD - 1, FRAME.nail],
    ]),
  },
  plain: {
    grid: [units(240), units(240)],
    at: [units(240) - NOTE_FOLD, 0, NOTE_FOLD, NOTE_FOLD],
    quiet: 'transparent',
    bright: '#f1e6d0',
    art: [1, 3, 5].map((x): Rect => [x, Math.round((NOTE_FOLD * 2) / 3), 1, 1, 'currentColor']),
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
      <g transform={`translate(${(CLASP - 9) / 2} ${Math.floor((CLASP - 9) / 2)})`}>
      {[1, 0].map((under) =>
        CROSS.map(([dot, x, y]) => (
          <rect key={`${under}:${x}:${y}`} x={x} y={y + under} width={1} height={1} fill={under ? BOOK.goldLight : 'currentColor'} className={MOVES} style={{ '--dx': `${dot - x}px`, '--dy': `${3 - y}px` } as CSSProperties} />
        )),
      )}
      </g>
    </svg>
  )
}

const LIT = 'group-hover/card:text-(color:--lit) group-has-[:focus-visible]/card:text-(color:--lit) has-[:popover-open]:text-(color:--lit) [@media(hover:none)]:text-(color:--lit)'
/** The ⋯'s own dots are not drawn (the part has its own), nor its hover background */
const BARE_TRIGGER = '[&>span>button]:!bg-transparent [&>span>button]:!bg-none [&>span>button]:!shadow-none [&>span>button>svg]:opacity-0'

/** Goes in a card's `marks`: a click on it does not open the card */
export default function CardMenu({ look, title, groups }: { look: CardLook; title: string; groups: TreeMenuGroup[] }) {
  const { grid, at, art, quiet, bright } = FITTINGS[look]
  // A book's menu is the clasp grown: the clasp stays as its top left corner (TreeMenu skin="brass"), so it does not move while it is open
  const book = look === 'image'
  const [x, y, w, h] = at
  const place: CSSProperties = { left: `${(x / grid[0]) * 100}%`, top: `${(y / grid[1]) * 100}%`, width: `${(w / grid[0]) * 100}%`, height: `${(h / grid[1]) * 100}%` }
  return (
    <div
      onClick={(e) => e.stopPropagation()}
      // A book's rises with the book
      className={`absolute z-10 ${book ? 'transition-transform duration-200 ease-out group-hover/card:-translate-y-[3px] group-has-[:popover-open]/card:-translate-y-[3px] motion-reduce:transition-none' : ''}`}
      style={place}
    >
      <div
        className={`group/fit relative size-full text-(color:--quiet) transition-[translate,filter,color] duration-150 ease-out motion-reduce:transition-none ${LIT} ${BARE_TRIGGER} ${look === 'plain' || book ? '' : 'hover:-translate-y-0.5'} ${look === 'plain' ? '' : book ? 'not-has-[:popover-open]:hover:brightness-125' : 'hover:brightness-125'}`}
        style={{ '--quiet': quiet, '--lit': bright } as CSSProperties}
      >
        <PixelRects rects={art} width={w} height={h} />
        {book && <DotsCross />}
        <TreeMenu label={`More: ${title}`} groups={groups} bg="none" fill skin={book ? 'brass' : 'leather'} />
      </div>
    </div>
  )
}

/** A pinned card's sign: a red pushpin at its top (not a button: Pin / Unpin is in the ⋯) */
const PIN_W = s(6)
const HEAD = s(3)
const PIN_H = HEAD + 2 + s(2)
const SHAFT = Math.floor(PIN_W / 2) - 1
const PIN: Rect[] = [
  [1, 0, PIN_W - 2, 1, '#0d0806'],
  [0, 1, 1, HEAD, '#0d0806'],
  [PIN_W - 1, 1, 1, HEAD, '#0d0806'],
  [1, HEAD + 1, PIN_W - 2, 1, '#0d0806'],
  [1, 1, PIN_W - 2, HEAD, '#9a2a2c'],
  [1, 1, s(2), 1, '#d8625a'],
  [1, HEAD, PIN_W - 2, 1, '#70161f'],
  [SHAFT, HEAD + 2, 1, s(2), '#9b9994'],
  [SHAFT + 1, HEAD + 2, 1, s(2), '#494642'],
]
export function PinMark({ look }: { look: CardLook }) {
  return (
    <span
      role="img"
      aria-label="Pinned"
      title="Pinned"
      className={`absolute -top-1.5 z-10 -translate-x-1/2 ${look === 'image' ? 'transition-transform duration-200 ease-out group-hover/card:-translate-y-[3px] group-has-[:popover-open]/card:-translate-y-[3px] motion-reduce:transition-none' : ''}`}
      // (a folder's is on its body, right of the tab with its name)
      style={{ width: PIN_W * PIXEL, height: PIN_H * PIXEL, left: look === 'folder' ? '66%' : '50%', ...(look === 'folder' ? { top: '6%' } : {}) }}
    >
      <PixelRects rects={PIN} width={PIN_W} height={PIN_H} />
    </span>
  )
}

import type { CSSProperties } from 'react'
import { scaled as s, units } from '../../../styles/pixelUnit'

// An article's Dashboard card drawn as a pixel-art book (BookArt.tsx draws it from the pixels here): a closed tome of brown leather seen from the front (in
// the map card's colours: its outlines, its paper),
// its stitched spine along the left with rivets on the hinge, a cover with faint diamonds, grain, scratches, worn edges and a debossed border,
// brass corners, its picture in a one-pixel outline, its pages and a ribbon bookmark
// along the bottom. The book fills the card's box, BOOK_W × BOOK_H
// pixels of the drawing (4:5, taller than wide, as tall as the other cards), in the app's pixel (styles/pixelUnit.ts; `s` turns a length of the first drawing, in 3.75px pixels, into it). The
// card's content (its picture, title, preview and date) is laid on the cover by cardFaces.tsx, placed on the same grid with `bookAt`.

// ── The colours to change ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export const BOOK = {
  /** The hard outline round everything */
  outline: '#0d0806',
  /** The back cover, seen along the left, its ridges and their shade, and its stitches */
  spine: '#311e16',
  ridge: '#573627',
  ridgeShade: '#100905',
  stitch: '#6e5f4c',
  /** The front cover: its face, the light line along its top and the shade along its right and bottom */
  cover: '#482a20',
  coverLight: '#593529',
  coverShade: '#382018',
  /** The faint shapes on the cover: its grain (darker and lighter streaks), small diamonds, scratches and worn specks */
  grainDark: '#3e241c',
  grainLight: '#523026',
  motif: '#502e25',
  scratch: '#623c2e',
  wear: '#6b4434',
  /** The debossed border round the cover: its pressed line and the light line beside it */
  deboss: '#311b13',
  emboss: '#563428',
  /** The hinge, where the cover meets the spine, and its rivets */
  hinge: '#382018',
  rivet: '#8d8b86',
  rivetShade: '#3b3936',
  /** The metal corners */
  gold: '#a17b2f',
  goldDeep: '#5d4413',
  goldLight: '#c3a767',
  /** The pages' edge: its light line on top, the lines between the pages, and its shaded line below */
  pages: '#b6a585',
  pagesLight: '#c9bb9a',
  pagesLine: '#9a8868',
  pagesShade: '#807055',
  /** The ribbon: in the book, its light fold, out of it, and its forked tip */
  ribbon: '#5a0e16',
  ribbonFold: '#70161f',
  ribbonLight: '#842028',
  ribbonTip: '#9a2a2c',
  /** Behind the picture (what shows when there is none), and the words there */
  picture: '#110a06',
  pictureInk: '#8e7c62',
  /** The title on the cover, and its shadow */
  ink: '#d9cdb4',
  inkShadow: '#000000',
} as const
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Pixels across and down the drawing: 4:5 (as near as whole pixels go), as tall as every other card (240px), so a row lines up */
export const BOOK_W = units(191.25)
export const BOOK_H = units(240)
/** The card's box (191.25 × 240px whatever the pixel is: the drawing fills it) */
export const BOOK_SIZE = 'h-60 w-[191.25px]'
/** The cover's right edge (its shaded column), where the right-hand parts are placed from */
const R = BOOK_W - 2
/** How wide the hinge is, and its rivets */
const HINGE = s(2)
/** The cover's left edge, past the spine (one pixel, and its outline) */
const C = 2
/** The bottom row (the outline), where the bottom parts are placed from */
const B = BOOK_H - 1

/** Where something on the cover goes, in pixels of the drawing (from the top left): its absolute position as percentages of the card */
export function bookAt(x: number, y: number, w: number, h: number): CSSProperties {
  const pct = (n: number, of: number) => `${(n / of) * 100}%`
  return { position: 'absolute', left: pct(x, BOOK_W), top: pct(y, BOOK_H), width: pct(w, BOOK_W), height: pct(h, BOOK_H) }
}

/** The pages' rows (a light one, their lines, a shaded one), and the cover's bottom strip under them (the outline below it): 22.5px in all */
const PAGE_ROWS = s(3)
const STRIP = s(6) - PAGE_ROWS - 1
const PAGES = B - STRIP - PAGE_ROWS
/** The front cover's bottom row, above the pages: where its bottom corner is */
const FRONT_LOW = PAGES - 1
/**
 * The debossed border on the cover (a pressed line, a light line inside it): its lines' columns and rows, two pixels in from the cover's top
 * (under the outline) and from the front's bottom (above the pages)
 */
export const BOOK_INNER = { left: s(6), right: R - s(2), top: s(3), bottom: FRONT_LOW - s(2) } as const
const INNER = BOOK_INNER
/** The picture's box: a one-pixel outline, the picture filling the rest; inside the border, a pixel from its lines (past the light line),
 *  centred across it, down to the middle of the book */
export const BOOK_FRAME = { x: INNER.left + 2, y: INNER.top + 2, w: INNER.right - INNER.left - 3, h: Math.round(BOOK_H / 2) - (INNER.top + 2) } as const
/** The title, under the picture, as wide as it and centred in the border, down to its bottom: three rows of 24px words */
export const BOOK_TITLE = { x: BOOK_FRAME.x, y: BOOK_FRAME.y + BOOK_FRAME.h + 1, w: BOOK_FRAME.w, h: s(21) } as const

type Rect = [x: number, y: number, w: number, h: number, fill: string]

/** A small seeded random (the same pixels on every book) */
function seeded(start: number) {
  let seed = start
  return () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
}

/** A brass corner on the front cover's right corner (the bottom one above the pages), flush with its edges: an L 7.5px thick along the top (or bottom) and down (or up) the
 *  right, lit along its outer edge, darker at its inner ends. `down`: the bottom corner */
const corner = (down: boolean): Rect[] => {
  // the cover's rows at the corner: its top one (1) or the front's bottom one, above the pages (FRONT_LOW)
  const edge = down ? FRONT_LOW : 1
  // its arms' length: the bottom one is a pixel longer
  const n = down ? s(7) : s(6)
  const thick = s(2)
  const x = R + 1 - n
  const along = down ? edge - thick + 1 : edge
  const upright = down ? edge - n + 1 : edge
  return [
    [x, along, n, thick, BOOK.gold],
    [R - thick + 1, upright, thick, n, BOOK.gold],
    // lit along the outer edge (the top's top row, the bottom's right column)
    down ? [R, upright, 1, n, BOOK.goldLight] : [x, edge, n, 1, BOOK.goldLight],
    // darker at the inner ends of the L
    [x, down ? along : along + 1, 1, thick - 1, BOOK.goldDeep],
    [R - thick + 1, down ? upright : upright + n - 1, thick, 1, BOOK.goldDeep],
  ]
}

/** The cover's grain, like worn leather: short faint streaks across it, a step off their row now and then */
function grain(): Rect[] {
  const next = seeded(7)
  const rects: Rect[] = []
  for (let y = 2; y < B - 2; y += 2) {
    for (let x = s(8 + next() * 6); x < R - 2; x += s(5 + next() * 9)) {
      const length = Math.min(s(2 + next() * 5), R - 1 - x)
      rects.push([x, y + (next() < 0.3 ? 1 : 0), length, 1, next() < 0.6 ? BOOK.grainDark : BOOK.grainLight])
    }
  }
  return rects
}

/** A faint pattern of small diamonds over the cover (each a ring of four pixels), every other row of them shifted half a step */
function diamonds(): Rect[] {
  const rects: Rect[] = []
  for (let row = 0, cy = s(9); cy < B - 4; row++, cy += s(6)) {
    for (let cx = s(11) + (row % 2) * s(4); cx < R - 2; cx += 2 * s(4)) {
      rects.push([cx, cy - 1, 1, 1, BOOK.motif], [cx - 1, cy, 1, 1, BOOK.motif], [cx + 1, cy, 1, 1, BOOK.motif], [cx, cy + 1, 1, 1, BOOK.motif])
    }
  }
  return rects
}

/** A few faint scratches on the cover, diagonal: where each starts, how long, and which way it slopes (1: down, -1: up) */
const SCRATCHES: [x: number, y: number, length: number, slope: 1 | -1][] = [
  [s(11), s(38), s(4), 1],
  [s(24), s(46), s(3), -1],
  [s(34), s(37), s(4), 1],
  [R - s(7), s(45), s(3), -1],
  [s(29), s(42), s(2), 1],
  [R - s(5), s(14), s(3), 1],
]
const scratches = (): Rect[] => SCRATCHES.flatMap(([x, y, length, slope]) => Array.from({ length }, (_, i): Rect => [x + i, y + i * slope, 1, 1, BOOK.scratch]))

/** Worn specks: lighter pixels along the cover's top and right edges, where it rubs */
function wear(): Rect[] {
  const next = seeded(23)
  const rects: Rect[] = []
  for (let x = s(8); x < R - 1; x += 2 + Math.floor(next() * 5)) rects.push([x, 2, 1 + Math.floor(next() * 2), 1, BOOK.wear])
  for (let y = s(10); y < INNER.bottom - 2; y += 2 + Math.floor(next() * 5)) rects.push([R - 1, y, 1, 1 + Math.floor(next() * 2), BOOK.wear])
  return rects
}

/** The debossed border on the cover (INNER): a pressed line all round, a light line inside it along its top and left */
const border = (): Rect[] => [
  [INNER.left, INNER.top, INNER.right - INNER.left + 1, 1, BOOK.deboss],
  [INNER.left, INNER.bottom, INNER.right - INNER.left + 1, 1, BOOK.deboss],
  [INNER.left, INNER.top, 1, INNER.bottom - INNER.top + 1, BOOK.deboss],
  [INNER.right, INNER.top, 1, INNER.bottom - INNER.top + 1, BOOK.deboss],
  [INNER.left + 1, INNER.top + 1, INNER.right - INNER.left - 1, 1, BOOK.emboss],
  [INNER.left + 1, INNER.top + 1, 1, INNER.bottom - INNER.top - 1, BOOK.emboss],
]

/** The hinge's rivets: a light head with a shaded lower right */
const rivets = (): Rect[] => [s(13), Math.round(BOOK_H / 2) - s(4), B - s(20)].flatMap((y): Rect[] => [
  [C, y, HINGE, HINGE, BOOK.rivet],
  [C + 1, y + HINGE - 1, HINGE - 1, 1, BOOK.rivetShade],
  [C + HINGE - 1, y + 1, 1, HINGE - 1, BOOK.rivetShade],
])

/** The spine (its outline and a pixel): its ridges (a light line, a shade under it) and its stitches down it between them */
const spine = (): Rect[] => [
  ...[s(7), s(10), B - s(12), B - s(9)].flatMap((y): Rect[] => [
    [1, y, 1, 1, BOOK.ridge],
    [1, y + 1, 1, 1, BOOK.ridgeShade],
  ]),
  ...Array.from({ length: Math.floor((B - s(30)) / s(5)) }, (_, i): Rect => [1, s(15) + i * s(5), 1, s(2), BOOK.stitch]),
]

/** The pages' edge: lines between the pages, broken here and there */
function pageLines(): Rect[] {
  const next = seeded(41)
  const rects: Rect[] = []
  for (let y = PAGES + 1; y < PAGES + PAGE_ROWS - 1; y++) {
    for (let x = C + 1 + Math.floor(next() * 4); x < R - s(4); x += s(6 + next() * 8)) rects.push([x, y, Math.min(s(3 + next() * 8), R - s(3) - x), 1, BOOK.pagesLine])
  }
  return rects
}

/** The ribbon: where it starts, how wide it is, and each side of its fork */
const RIBBON = { x: s(14), w: s(7), fork: Math.max(2, s(2)) } as const

/** The pixels of the book, back to front */
export const BOOK_PIXELS: Rect[] = [
  // The spine (the back cover, seen along the left, one pixel), its top and bottom stepping in to the cover's corners
  [1, 2, 1, B - 3, BOOK.spine],
  ...spine(),
  // The front cover: its face, a light line along the top, a shade along the right and bottom, the hinge and its rivets
  [C, 1, R - C + 1, B - 1, BOOK.cover],
  [C, 1, R - C + 1, 1, BOOK.coverLight],
  [R, 1, 1, B - 1, BOOK.coverShade],
  [C, B - 1, R - C + 1, 1, BOOK.coverShade],
  [C, 1, HINGE, B - 1, BOOK.hinge],
  [C + HINGE, 2, 1, B - 3, BOOK.coverLight],
  ...rivets(),
  // The faint shapes on the cover
  ...diamonds(),
  ...grain(),
  ...scratches(),
  ...wear(),
  ...border(),
  // The brass corners
  ...corner(false),
  ...corner(true),
  // The pages' edge, between the cover's bottom rows
  [C, PAGES, R - C - s(2), PAGE_ROWS, BOOK.pages],
  [C, PAGES, R - C - s(2), 1, BOOK.pagesLight],
  ...pageLines(),
  [C, PAGES + PAGE_ROWS - 1, R - C - s(2), 1, BOOK.pagesShade],
  // The outline: top, right, bottom, and the spine's left with its steps
  [C, 0, BOOK_W - C, 1, BOOK.outline],
  [BOOK_W - 1, 1, 1, B, BOOK.outline],
  [C, B, BOOK_W - C, 1, BOOK.outline],
  [0, 2, 1, B - 3, BOOK.outline],
  [1, 1, 1, 1, BOOK.outline],
  [1, B - 1, 1, 1, BOOK.outline],
  // The ribbon: in the pages (a lighter fold down its left), out over the bottom of the cover, its forked tip on the bottom edge
  [RIBBON.x, PAGES, RIBBON.w, PAGE_ROWS, BOOK.ribbon],
  [RIBBON.x, PAGES, 1, PAGE_ROWS, BOOK.ribbonFold],
  [RIBBON.x, B - STRIP, RIBBON.w, STRIP - 1, BOOK.ribbonLight],
  [RIBBON.x, B - 1, RIBBON.fork, 1, BOOK.ribbonTip],
  [RIBBON.x + RIBBON.w - RIBBON.fork, B - 1, RIBBON.fork, 1, BOOK.ribbonTip],
  [RIBBON.x, B, RIBBON.fork - 1, 1, BOOK.ribbonTip],
  [RIBBON.x + RIBBON.w - RIBBON.fork + 1, B, RIBBON.fork - 1, 1, BOOK.ribbonTip],
]

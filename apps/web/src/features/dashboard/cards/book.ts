import type { CSSProperties } from 'react'
import { scaled as s, units } from '../../../styles/pixelUnit'
import { CARD_H } from './cardStyles'

// An article's Dashboard card drawn as a pixel-art book (BookArt.tsx draws it from the pixels here): a closed tome of brown leather seen from the front (in
// the map card's colours: its outlines, its paper),
// its stitched spine along the left with rivets on the hinge, a cover with a little faint grain and a debossed border,
// brass corners, its picture in a one-pixel outline, its pages and a ribbon bookmark
// along the bottom. The book fills the card's box, BOOK_W × BOOK_H
// pixels of the drawing (4:5, taller than wide, as tall as the other cards), in the app's pixel (styles/pixelUnit.ts; `s` turns a length of the first drawing, in 3.75px pixels, into it). The
// card's content (its picture, title, preview and date) is laid on the cover by cardFaces.tsx, placed on the same grid with `bookAt`.

// ── The colours to change ─────────────────────────────────────────────────────────────────────────────────────────────────────────
/** The leather: a dark brown; every leather colour below is lighter or darker from it */
const LEATHER = '#3f2415'
export const BOOK = {
  /** The hard outline round everything */
  outline: '#0d0806',
  /** The back cover, seen along the left, its ridges and their shade, and its stitches */
  spine: `color-mix(in srgb, ${LEATHER} 65%, #000)`,
  ridge: `color-mix(in srgb, ${LEATHER} 88%, #fff)`,
  ridgeShade: `color-mix(in srgb, ${LEATHER} 35%, #000)`,
  stitch: `color-mix(in srgb, ${LEATHER} 45%, #c9bb9a)`,
  /** The front cover: its face, the light line along its top and the shade along its right and bottom */
  cover: `${LEATHER}`,
  coverLight: `color-mix(in srgb, ${LEATHER} 88%, #fff)`,
  coverShade: `color-mix(in srgb, ${LEATHER} 78%, #000)`,
  /** The faint streaks of grain on the cover */
  grainDark: `color-mix(in srgb, ${LEATHER} 87%, #000)`,
  /** The debossed border round the cover: its pressed line and the light line beside it */
  deboss: `color-mix(in srgb, ${LEATHER} 72%, #000)`,
  emboss: `color-mix(in srgb, ${LEATHER} 87%, #fff)`,
  /** The hinge, where the cover meets the spine, and its rivets */
  hinge: `color-mix(in srgb, ${LEATHER} 78%, #000)`,
  rivet: '#8d8b86',
  rivetShade: '#3b3936',
  rivetLight: '#c4c2bc',
  /** The metal corner at the bottom */
  brass: '#a17b2f',
  brassDeep: '#5d4413',
  brassLight: '#c3a767',
  /** The one at the top, and the clasp over it: the big Create buttons' gold (create_gold in styles/colourStyles.ts), deeper and lighter */
  gold: 'var(--create-gold)',
  goldDeep: 'color-mix(in srgb, var(--create-gold) 55%, #000)',
  goldLight: 'color-mix(in srgb, var(--create-gold) 65%, #fff)',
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

/** Pixels across and down the drawing: 4:5 (as near as whole pixels go), as tall as every other card (CARD_H), so a row lines up */
export const BOOK_W = units(222)
export const BOOK_H = units(CARD_H)
/** The card's box (222 × 276px whatever the pixel is: the drawing fills it) */
export const BOOK_SIZE = 'h-[276px] w-[222px]'
/** The cover's right edge (its shaded column), where the right-hand parts are placed from */
const R = BOOK_W - 2
/** How wide the hinge is, and its rivets */
const HINGE = s(2)
/** The cover's left edge, past the spine (one pixel, and its outline) */
const C = 3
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
export const BOOK_FRAME = { x: INNER.left + 3, y: INNER.top + 3, w: INNER.right - INNER.left - 5, h: Math.round(BOOK_H / 2) - (INNER.top + 3) } as const
/** The title, under the picture, as wide as it and centred in the border, down to its bottom: three rows of 24px words */
const TITLE_TOP = BOOK_FRAME.y + BOOK_FRAME.h + 1
export const BOOK_TITLE = { x: BOOK_FRAME.x, y: TITLE_TOP, w: BOOK_FRAME.w, h: INNER.bottom - TITLE_TOP - 2 } as const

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
  const [face, deep, light] = down ? [BOOK.brass, BOOK.brassDeep, BOOK.brassLight] : [BOOK.gold, BOOK.goldDeep, BOOK.goldLight]
  return [
    [x, along, n, thick, face],
    [R - thick + 1, upright, thick, n, face],
    // lit along the outer edge (the top's top row, the bottom's right column)
    down ? [R, upright, 1, n, light] : [x, edge, n, 1, light],
    // darker at the inner ends of the L
    [x, down ? along : along + 1, 1, thick - 1, deep],
    [R - thick + 1, down ? upright : upright + n - 1, thick, 1, deep],
    // a small nail head where the arms meet
    [R - thick + 2, down ? edge - thick + 2 : edge + 2, 2, 2, deep],
    [R - thick + 2, down ? edge - thick + 2 : edge + 2, 1, 1, light],
  ]
}

/** The cover's grain: a few short, faint streaks, far apart */
function grain(): Rect[] {
  const next = seeded(7)
  const rects: Rect[] = []
  for (let y = 8; y < B - 6; y += 8) {
    for (let x = s(8 + next() * 16); x < R - s(6); x += s(20 + next() * 16)) rects.push([x, y, s(3 + next() * 3), 1, BOOK.grainDark])
  }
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

/** The hinge's rivets: a round head, lit at its top left, shaded at its lower right */
const rivets = (): Rect[] => [s(13), Math.round(BOOK_H / 2) - s(4), B - s(20)].flatMap((y): Rect[] => [
  [C + 1, y, HINGE - 2, HINGE, BOOK.rivet],
  [C, y + 1, HINGE, HINGE - 2, BOOK.rivet],
  [C + 1, y + HINGE - 1, HINGE - 2, 1, BOOK.rivetShade],
  [C + HINGE - 1, y + 1, 1, HINGE - 2, BOOK.rivetShade],
  [C + 1, y + 1, 1, 1, BOOK.rivetLight],
])

/** The spine (two pixels): its ridges (a light line, a shade under it) and its stitches down it between them */
const spine = (): Rect[] => [
  ...[s(7), s(10), B - s(12), B - s(9)].flatMap((y): Rect[] => [
    [1, y, 2, 1, BOOK.ridge],
    [1, y + 1, 2, 1, BOOK.ridgeShade],
  ]),
  ...Array.from({ length: Math.floor((B - s(30)) / s(5)) }, (_, i): Rect => [1, s(15) + i * s(5), 1, s(2), BOOK.stitch]),
]

/** The pages' edge: lines between the pages, broken here and there */
function pageLines(): Rect[] {
  const next = seeded(41)
  const rects: Rect[] = []
  for (let y = PAGES + 2; y < PAGES + PAGE_ROWS - 1; y += 2) {
    for (let x = C + 1 + Math.floor(next() * 4); x < R - s(4); x += s(6 + next() * 8)) rects.push([x, y, Math.min(s(3 + next() * 8), R - s(3) - x), 1, BOOK.pagesLine])
  }
  return rects
}

/** The ribbon: where it starts, how wide it is, and each side of its fork */
const RIBBON = { x: s(14), w: s(7), fork: Math.max(2, s(2)) } as const

/** The pixels of the book, back to front */
export const BOOK_PIXELS: Rect[] = [
  // The spine (the back cover, seen along the left, two pixels), its top and bottom stepping in to the cover's corners
  [1, 3, 2, B - 5, BOOK.spine],
  [2, 2, 1, 1, BOOK.spine],
  [2, B - 2, 1, 1, BOOK.spine],
  ...spine(),
  // The front cover: its face, a light line along the top, a shade along the right and bottom, the hinge and its rivets
  [C, 1, R - C + 1, B - 1, BOOK.cover],
  [C, 1, R - C + 1, 1, BOOK.coverLight],
  [R, 1, 1, B - 1, BOOK.coverShade],
  [C, B - 1, R - C + 1, 1, BOOK.coverShade],
  [C, 1, HINGE, B - 1, BOOK.hinge],
  [C + HINGE - 1, 1, 1, B - 1, BOOK.deboss],
  [C + HINGE, 2, 1, B - 3, BOOK.coverLight],
  ...rivets(),
  ...grain(),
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
  [0, 3, 1, B - 5, BOOK.outline],
  [2, 1, 1, 1, BOOK.outline],
  [1, 2, 1, 1, BOOK.outline],
  [1, B - 2, 1, 1, BOOK.outline],
  [2, B - 1, 1, 1, BOOK.outline],
  // The ribbon: in the pages (a lighter fold down its left), out over the bottom of the cover, its forked tip on the bottom edge
  [RIBBON.x, PAGES, RIBBON.w, PAGE_ROWS, BOOK.ribbon],
  [RIBBON.x, PAGES, 1, PAGE_ROWS, BOOK.ribbonFold],
  [RIBBON.x, B - STRIP, RIBBON.w, STRIP - 2, BOOK.ribbonLight],
  // the forked tip: each side narrowing, row by row
  ...[0, 1, 2].flatMap((row): Rect[] => [
    [RIBBON.x, B - 2 + row, RIBBON.fork - row, 1, BOOK.ribbonTip],
    [RIBBON.x + RIBBON.w - RIBBON.fork + row, B - 2 + row, RIBBON.fork - row, 1, BOOK.ribbonTip],
  ]),
]

import { seededRandom } from '../../../lib/seededRandom'
import { scaled, units } from '../../../styles/pixelUnit'
import { CARD_H, CARD_W } from './cardStyles'

// A map's Dashboard card, in pixel art, in three layers (cardFaces.tsx stacks them): a sheet of old paper with a torn, slightly cracked edge
// in a frame of four wooden planks, the map (smooth, not pixel art) printed on the paper. The frame (FRAME_PIXELS): two horizontal planks
// across the top and bottom and two vertical ones down the sides, crossing at the corners with their ends sticking out a little, the
// horizontal ones in front (casting a shadow on the vertical ones), a nail through each crossing; each plank outlined, its grain running
// along it, its outer row lighter. The paper (paperPixels): speckled, darker along its torn edge, on the dark backing behind it. The marks
// (paperMarks): its folds, and a few cracks running in from its edge. Each map has its own paper (its id is the seed); the frame is the same
// on every card. FRAME_W × FRAME_H pixels of the app's pixel (styles/pixelUnit.ts): the card's size whatever that is.

// ── The colours to change ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export const FRAME = {
  /** The planks' dark outline */
  outline: '#0d0806',
  /** The wood: its two tones, its grain (darker and lighter streaks), knots, and the shadow a horizontal plank casts on a vertical one */
  wood: '#5c402d',
  woodAlt: '#503727',
  grainDark: '#3e2c1d',
  grainLight: '#705038',
  knot: '#140c06',
  joint: '#322418',
  /** The nails at the crossings: their light top left, and the rest of their head */
  nailLight: '#9b9994',
  nail: '#494642',
  /** The backing behind the paper (what shows through its tears and cracks) */
  backing: '#0a0604',
  /** The paper: its colour, speckles a little darker and lighter (and its stains), and its aged edge */
  paper: '#c6b38c',
  paperDark: '#b29d75',
  paperLight: '#d4c4a0',
  paperEdge: '#8a7049',
  /** A fold: its crease (in shade) and the light ridge beside it */
  crease: 'rgb(55 30 12 / 0.28)',
  ridge: 'rgb(255 238 205 / 0.14)',
  /** The torn fibres along a crack */
  fibre: '#d6c4a0',
  /** The shadow the frame casts on the paper, along the top and left */
  shadow: 'rgb(0 0 0 / 0.5)',
} as const
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Pixels across and down the card */
export const FRAME_W = units(CARD_W)
export const FRAME_H = units(CARD_H)
/** How wide a plank is (pixels): its outline on each side and the wood between them (WOOD rows) */
const PLANK = units(16) - 1
export const WOOD = PLANK - 2
/** How far the planks' ends stick out past the ones they cross (pixels) */
export const OVERHANG = units(8)
/** How far in from the card's edge the frame reaches (pixels): the overhang and a plank */
export const FRAME_BORDER = OVERHANG + PLANK
/** Where the paper lies (a pixel in from the planks, the backing showing between, the planks' shadow on its top and left edges) and where
 *  the map printed on it starts (a margin of paper round it) */
const PAPER_FROM = FRAME_BORDER + 1
export const MAP_INSET = PAPER_FROM + units(12)
type Rect = [x: number, y: number, w: number, h: number, fill: string]
const LAST_X = FRAME_W - 1
const LAST_Y = FRAME_H - 1
const LONGEST = Math.max(FRAME_W, FRAME_H)

/** Whether pixel (x, y) is in the frame's opening (where the paper lies) */
const inOpening = (x: number, y: number) => x >= FRAME_BORDER && y >= FRAME_BORDER && x <= LAST_X - FRAME_BORDER && y <= LAST_Y - FRAME_BORDER

/** Pixels as rectangles: each run of one colour along a row is one */
function runs(colourAt: (x: number, y: number) => string | null): Rect[] {
  const rects: Rect[] = []
  for (let y = 0; y < FRAME_H; y++) {
    let run: Rect | null = null
    for (let x = 0; x < FRAME_W; x++) {
      const colour = colourAt(x, y)
      if (run && colour === run[4]) run[2]++
      else {
        if (run) rects.push(run)
        run = colour ? [x, y, 1, 1, colour] : null
      }
    }
    if (run) rects.push(run)
  }
  return rects
}

/** The planks' grain: for each plank (top, bottom, left, right) and each of its rows of wood, a colour per pixel along it, in streaks */
const GRAIN: string[][][] = (() => {
  const next = seededRandom('map-frame-wood')
  return [0, 1, 2, 3].map(() =>
    Array.from({ length: WOOD }, (_, row) => {
      const base = row >= WOOD / 2 ? FRAME.woodAlt : FRAME.wood
      const line: string[] = []
      while (line.length < LONGEST) {
        const roll = next()
        const colour = roll < 0.22 ? FRAME.grainDark : roll < 0.38 ? FRAME.grainLight : base
        const length = colour === base ? scaled(3 + next() * 8) : scaled(2 + next() * 6)
        for (let i = 0; i < length; i++) line.push(colour)
        if (next() < 0.06) line.push(FRAME.knot)
      }
      return line
    }),
  )
})()

/** Which plank a row (or column; `last`: the last one) is in: 0 the first (top or left), 1 the second, and how far across it; none: in neither */
function plankAt(v: number, last: number): { index: number; across: number } | null {
  if (v >= OVERHANG && v < OVERHANG + PLANK) return { index: 0, across: v - OVERHANG }
  if (v > last - OVERHANG - PLANK && v <= last - OVERHANG) return { index: 1, across: v - (last - OVERHANG - PLANK + 1) }
  return null
}

/** A pixel of a plank: `across` it (0 and PLANK - 1 its outline), `along` it (0 and `last` its ends); its corners rounded off */
function plankPixel(plank: number, across: number, along: number, last: number): string | null {
  const end = along === 0 || along === last
  const edge = across === 0 || across === PLANK - 1
  if (end && edge) return null
  if (end || edge) return FRAME.outline
  const row = across - 1
  const grain = GRAIN[plank][row][along]
  // its outer row a touch lighter
  return row === (plank === 1 || plank === 3 ? WOOD - 1 : 0) && grain === FRAME.wood ? FRAME.grainLight : grain
}

/** The colour of a pixel of the frame (none: off the planks and out of the paper's shadow) */
function woodAt(x: number, y: number): string | null {
  const h = plankAt(y, LAST_Y)
  const v = plankAt(x, LAST_X)
  // A crossing: the horizontal plank in front, with a nail through the middle of it
  if (h && v) {
    const [nx, ny] = [v.across, h.across]
    // (a round head: a ring of the wood round it, its corners cut in the dark of its hole, lit from the top left)
    if (nx >= 2 && nx < WOOD && ny >= 2 && ny < WOOD) {
      if ((nx === 2 || nx === WOOD - 1) && (ny === 2 || ny === WOOD - 1)) return FRAME.outline
      return nx + ny <= WOOD ? FRAME.nailLight : FRAME.nail
    }
  }
  if (h) return plankPixel(h.index, h.across, x, LAST_X)
  if (v) {
    // just under the top plank, its shadow
    if (y === OVERHANG + PLANK && v.across > 0 && v.across < PLANK - 1) return FRAME.joint
    return plankPixel(2 + v.index, v.across, y, LAST_Y)
  }
  // The paper: the planks' shadow along its top and left
  if (inOpening(x, y) && x >= PAPER_FROM && y >= PAPER_FROM && (y === PAPER_FROM || x === PAPER_FROM)) return FRAME.shadow
  return null
}

/** The frame's pixels (the same on every card) */
export const FRAME_PIXELS: Rect[] = runs(woodAt)

/** How much is torn off each side of a map's paper, at each pixel along it: none mostly, a pixel now and then, two rarely */
function tornEdges(next: () => number): number[][] {
  return [0, 1, 2, 3].map(() => Array.from({ length: LONGEST }, () => {
    const roll = next()
    return roll < 0.85 ? 0 : roll < 0.93 ? 1 : roll < 0.98 ? 2 : 3
  }))
}

/**
 * A map's paper, under its map: the backing filling the frame's opening, and the sheet on it, a pixel in from the frame, its edges torn
 * (tornEdges), the pixels along them darker (aged), the rest speckled, with a stain or two.
 */
export function paperPixels(seed: string): Rect[] {
  const next = seededRandom(`${seed}:paper`)
  const [top, bottom, left, right] = tornEdges(next)
  const [toX, toY] = [LAST_X - PAPER_FROM, LAST_Y - PAPER_FROM]
  const onPaper = (x: number, y: number) =>
    x >= PAPER_FROM + left[y] && x <= toX - right[y] && y >= PAPER_FROM + top[x] && y <= toY - bottom[x] &&
    // its corners a little rounded off by wear
    !((x === PAPER_FROM || x === toX) && (y === PAPER_FROM || y === toY))
  const stains = Array.from({ length: 2 }, () => ({ x: PAPER_FROM + next() * (toX - PAPER_FROM), y: PAPER_FROM + next() * (toY - PAPER_FROM), r: scaled(3 + next() * 4) }))
  const speck = seededRandom(`${seed}:speck`)
  return runs((x, y) => {
    if (!inOpening(x, y)) return null
    if (!onPaper(x, y)) return FRAME.backing
    if (!onPaper(x - 1, y) || !onPaper(x + 1, y) || !onPaper(x, y - 1) || !onPaper(x, y + 1)) return FRAME.paperEdge
    if (stains.some((s) => (x - s.x) ** 2 + (y - s.y) ** 2 < s.r * s.r)) return FRAME.paperDark
    const roll = speck()
    return roll < 0.12 ? FRAME.paperDark : roll < 0.24 ? FRAME.paperLight : FRAME.paper
  })
}

/** How many cracks a map's paper has, and how far in (pixels) the longest goes from its edge */
export const CRACK_COUNT = 4
export const CRACK_REACH = scaled(4)

/**
 * What lies over a map's paper and its map: the two folds across it (a crease in shade, a light ridge beside it), and a few
 * small cracks running in from the paper's edge into the map, narrowing to a point, with light torn fibres along them.
 */
export function paperMarks(seed: string): Rect[] {
  const next = seededRandom(`${seed}:marks`)
  const [toX, toY] = [LAST_X - PAPER_FROM, LAST_Y - PAPER_FROM]
  const [middleX, middleY] = [Math.floor(FRAME_W / 2), Math.floor(FRAME_H / 2)]
  const [spanX, spanY] = [toX - PAPER_FROM + 1, toY - PAPER_FROM + 1]
  const rects: Rect[] = [
    [middleX - 1, PAPER_FROM + 1, 1, spanY - 2, FRAME.crease],
    [middleX, PAPER_FROM + 1, 1, spanY - 2, FRAME.ridge],
    [PAPER_FROM + 1, middleY - 1, spanX - 2, 1, FRAME.crease],
    [PAPER_FROM + 1, middleY, spanX - 2, 1, FRAME.ridge],
  ]
  for (let c = 0; c < CRACK_COUNT; c++) {
    const side = Math.floor(next() * 4)
    const along = MAP_INSET + scaled(3) + Math.floor(next() * ((side % 2 ? FRAME_H : FRAME_W) - 2 * MAP_INSET - 2 * scaled(3)))
    const deep = 5 + Math.floor(next() * (CRACK_REACH - 4))
    const lean = next() < 0.5 ? -1 : 1
    // A pixel `k` in from the paper's edge on its side, `t` along it, as (x, y)
    const at = (k: number, t: number): [number, number] =>
      side === 0 ? [t, PAPER_FROM + k] : side === 1 ? [toX - k, t] : side === 2 ? [t, toY - k] : [PAPER_FROM + k, t]
    for (let k = 0; k < deep; k++) {
      const t = along + Math.floor(k / 2) * lean
      const [x, y] = at(k, t)
      rects.push([x, y, 1, 1, FRAME.backing])
      // two wide near the edge; fibres beside it further in
      const [bx, by] = at(k, t + lean)
      rects.push([bx, by, 1, 1, k < 3 ? FRAME.backing : FRAME.fibre])
    }
  }
  return rects
}


/** The side of a map's button, a square wooden plate (pixels) */
export const PLATE = units(36)

/** A plate of the frame's wood, a button or a label: outlined with its corners cut, lit along its top and left, in thick shade along its bottom and right,
 *  a few streaks of grain, its shadow a pixel out below and right */
export function woodPlate(w: number = PLATE, h: number = PLATE): Rect[] {
  const [right, bottom] = [w - 1, h - 1]
  return [
    [2, h, w - 3, 1, FRAME.shadow],
    [w, 3, 1, h - 4, FRAME.shadow],
    [right, h - 2, 1, 1, FRAME.shadow],
    [right - 1, bottom, 1, 1, FRAME.shadow],
    // its corners cut in two steps
    [2, 0, w - 4, h, FRAME.outline],
    [1, 1, w - 2, h - 2, FRAME.outline],
    [0, 2, w, h - 4, FRAME.outline],
    [2, 1, w - 4, h - 2, FRAME.wood],
    [1, 2, w - 2, h - 4, FRAME.wood],
    [3, 4, scaled(3), 1, FRAME.grainDark],
    [right - 3 - scaled(4), bottom - 4, scaled(3), 1, FRAME.grainDark],
    [4, 5, scaled(2), 1, FRAME.grainLight],
    [2, bottom - 3, w - 4, 2, FRAME.joint],
    [1, bottom - 3, w - 2, 2, FRAME.joint],
    [right - 3, 2, 2, h - 4, FRAME.joint],
    [2, 1, w - 4, 1, FRAME.grainLight],
    [1, 2, 1, h - 4, FRAME.grainLight],
  ]
}

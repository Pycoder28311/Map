import { seededRandom } from '../../../lib/seededRandom'

// The map of the page that doesn't exist (components/WrongPath.tsx), as the app's map icon: a sheet open from its three folds, in pixels, with a
// thick outline. Its paper is old: a few tones mixed in a 4 × 4 dither (as 16-bit games did), stained, darker into the folds and along the
// edges, speckled, its edge nicked, faint height lines printed on it. The path (WALK) and the X at its end are animated over it.

// ── The colours to change ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const OUTLINE = '#33202a'
/** The paper, dark to light */
const TONES = ['#96703f', '#ae874f', '#c49e63', '#d8b67a', '#e8cb93', '#f3dcaa', '#fbecc6']
/** Where each part is in them: the middle one is turned from the light */
const PART_TONE = [4.6, 3.1, 4.4]
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A part's width and height, and how much lower one side of it is than the other (pixels) */
const PART_W = 54
const PART_H = 90
const SLANT = 12
export const MAP_W = PART_W * 3
export const MAP_H = PART_H + SLANT
const LINE = 2

/** The 4 × 4 dither: where each pixel of a square turns to the next tone (0 to 1) */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)

const partOf = (x: number) => Math.min(2, Math.floor(x / PART_W))
/** How much lower the paper is at column `x`: down, up, down, up at the four sides of the three parts, as the icon */
function drop(x: number): number {
  const part = partOf(x)
  const across = (x - part * PART_W) / (PART_W - 1)
  return Math.round(SLANT * (part === 1 ? across : 1 - across))
}

type Point = readonly [x: number, y: number]

/** The path on the flat sheet, left to right: a wave that ends at the X */
const X_AT = 132
const wave = (x: number) => 50 + 19 * Math.cos((x - 18) / 20)
/** ...and on the folded one */
const onSheet = (x: number): Point => [Math.round(x), Math.round(wave(x)) + drop(Math.round(x))]

/** The X's middle: the end of the path */
export const X_MARK: Point = onSheet(X_AT)

/** The path's dashes, in the order they are walked: `gap` pixels apart along it, none under the X */
export const WALK: readonly Point[] = (() => {
  const gap = 9.5
  const out: Point[] = []
  let left = 0
  for (let x = 18; x < X_AT; x += 0.1) {
    left -= Math.hypot(0.1, wave(x) - wave(x - 0.1))
    if (left > 0 || Math.hypot(x - X_AT, wave(x) - wave(X_AT)) < 18) continue
    out.push(onSheet(x))
    left = gap
  }
  return out
})()

/** Soft random values, 0 to 1: random ones on a grid of `cell` pixels, blended between */
function blotches(seed: string, cell: number) {
  const next = seededRandom(seed)
  const cols = Math.ceil(MAP_W / cell) + 2
  const values = Array.from({ length: cols * (Math.ceil(PART_H / cell) + 2) }, () => next())
  const smooth = (t: number) => t * t * (3 - 2 * t)
  return (x: number, y: number) => {
    const [cx, cy] = [Math.floor(x / cell), Math.floor(y / cell)]
    const [tx, ty] = [smooth(x / cell - cx), smooth(y / cell - cy)]
    const v = (i: number, j: number) => values[(cy + j) * cols + cx + i]!
    return (v(0, 0) * (1 - tx) + v(1, 0) * tx) * (1 - ty) + (v(0, 1) * (1 - tx) + v(1, 1) * tx) * ty
  }
}

/** The sheet: for each colour, an SVG path of its pixels */
export function wrongPathMap(): { fill: string; d: string }[] {
  const next = seededRandom('wrong-path-paper')
  const stain = blotches('wrong-path-stains', 17)
  const height = blotches('wrong-path-heights', 30)

  // Nicks in the edge: how far it is worn in along each side, mostly not at all
  const nicks = (length: number) => {
    const depth = Array<number>(length).fill(0)
    for (let i = 6 + Math.floor(next() * 12); i < length - 8; i += 10 + Math.floor(next() * 24)) {
      const wide = 2 + Math.floor(next() * 4)
      for (let k = 0; k < wide; k++) depth[i + k] = 1 + (wide > 3 && k > 0 && k < wide - 1 ? 1 : 0)
    }
    // its corners rounded in steps
    ;[3, 1, 1].forEach((d, i) => (depth[i] = depth[length - 1 - i] = d))
    return depth
  }
  const [top, bottom, left, right] = [nicks(MAP_W), nicks(MAP_W), nicks(PART_H), nicks(PART_H)]
  // (x, y) on the flat sheet: the folds only move each column down
  const onPaper = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < MAP_W && y < PART_H && y >= top[x]! && y < PART_H - bottom[x]! && x >= left[y]! && x < MAP_W - right[y]!
  const isEdge = (x: number, y: number) => {
    for (let k = 1; k <= LINE; k++) if (!onPaper(x - k, y) || !onPaper(x + k, y) || !onPaper(x, y - k) || !onPaper(x, y + k)) return true
    return false
  }
  const LEVELS = 6
  const level = (x: number, y: number) => Math.floor(height(x, y) * LEVELS)

  function colourAt(x: number, y: number): string | null {
    if (!onPaper(x, y)) return null
    if (isEdge(x, y)) return OUTLINE
    const part = partOf(x)
    let tone = PART_TONE[part]! + (stain(x, y) - 0.5) * 2
    // the folds: the first stands up (light on its ridge, in shade behind it), the second lies down (dark into it)
    const first = x - PART_W
    const second = x - 2 * PART_W
    if (first === -1) tone += 1.6
    else if (first >= 0 && first < 7) tone -= (7 - first) * 0.16
    if (second >= -8 && second < 6) tone -= (second < 0 ? 8 + second : 6 - second) * 0.17
    // light on the top edge, worn dark toward the others
    const fromTop = y - top[x]! - LINE
    const fromBottom = PART_H - 1 - bottom[x]! - LINE - y
    if (fromTop < 2) tone += 1.2
    tone -= Math.max(0, 7 - fromBottom) * 0.26 + Math.max(0, 6 - Math.min(x, MAP_W - 1 - x)) * 0.2
    // a height line, faint and broken; specks
    if ((level(x, y) !== level(x + 1, y) || level(x, y) !== level(x, y + 1)) && (x + y) % 7 < 5) tone -= 1.1
    const speck = next()
    if (speck < 0.012) tone -= 1.6
    else if (speck > 0.99) tone += 1.2
    const floor = Math.floor(tone)
    const index = floor + (tone - floor > BAYER[(y % 4) * 4 + (x % 4)]! ? 1 : 0)
    return TONES[Math.max(0, Math.min(TONES.length - 1, index))]!
  }

  // One path a colour: each run of it down a column is a rectangle
  const paths = new Map<string, string>()
  for (let x = 0; x < MAP_W; x++) {
    const column = Array.from({ length: PART_H }, (_, y) => colourAt(x, y))
    for (let y = 0; y < PART_H; ) {
      const fill = column[y]
      let end = y + 1
      while (end < PART_H && column[end] === fill) end++
      if (fill) paths.set(fill, `${paths.get(fill) ?? ''}M${x} ${y + drop(x)}h1v${end - y}h-1z`)
      y = end
    }
  }
  return [...paths].map(([fill, d]) => ({ fill, d }))
}

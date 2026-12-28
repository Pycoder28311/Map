// The map of the page that doesn't exist (components/WrongPath.tsx), as the app's map icon: a sheet folded in three, in big flat pixels
// with a thick outline. Each part is its own drawing, so the outer two can unfold from the middle one. Only the paper is drawn here: the path
// (WALK) and the X at its end are animated over it.

// ── The colours to change ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const OUTLINE = '#33202a'
/** The paper of the outer parts, and of the middle one, which is turned from the light: the paper, its light top edge, its shaded bottom edge */
const PAPER = [
  { paper: '#f0d9a4', light: '#fbecc6', shade: '#d6b579' },
  { paper: '#d9b97e', light: '#e8ce98', shade: '#bd985f' },
] as const
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A part's width and height, and how much lower one side of it is than the other (pixels) */
export const PART_W = 36
const PART_H = 60
const SLANT = 8
export const MAP_W = PART_W * 3
export const MAP_H = PART_H + SLANT
const LINE = 2

/** How much lower the paper is at column `x`: down, up, down at the four sides of the three parts, as the icon */
function drop(x: number): number {
  const part = Math.min(2, Math.floor(x / PART_W))
  const across = (x - part * PART_W) / (PART_W - 1)
  return Math.round(SLANT * (part === 1 ? across : 1 - across))
}

/** The three parts, left to right: for each colour, an SVG path of its pixels */
export const PARTS: { fill: string; d: string }[][] = [0, 1, 2].map((part) => {
  const { paper, light, shade } = PAPER[part === 1 ? 1 : 0]
  const paths = new Map<string, string>()
  const column = (x: number, y: number, h: number, fill: string) => paths.set(fill, `${paths.get(fill) ?? ''}M${x} ${y}h1v${h}h-1z`)
  for (let x = part * PART_W; x < (part + 1) * PART_W; x++) {
    const top = drop(x)
    const side = Math.min(x, MAP_W - 1 - x) // from the sheet's own left or right side
    if (side < LINE) {
      // its corners a pixel in, so they look round
      column(x, top + (side === 0 ? LINE : 0), PART_H - (side === 0 ? 2 * LINE : 0), OUTLINE)
      continue
    }
    column(x, top, LINE, OUTLINE)
    column(x, top + LINE, 2, light)
    column(x, top + LINE + 2, PART_H - 2 * LINE - 5, paper)
    column(x, top + PART_H - LINE - 3, 3, shade)
    column(x, top + PART_H - LINE, LINE, OUTLINE)
  }
  return [...paths].map(([fill, d]) => ({ fill, d }))
})

type Point = readonly [x: number, y: number]

/** The path on the flat sheet, left to right: a wave that ends at the X */
const X_AT = 88
const wave = (x: number) => 33 + 13 * Math.cos((x - 12) / 13.5)
/** ...and on the folded one */
const onSheet = (x: number): Point => [Math.round(x), Math.round(wave(x)) + drop(Math.round(x))]

/** The X's middle: the end of the path */
export const X_MARK: Point = onSheet(X_AT)

/** The path's dashes, in the order they are walked: `gap` pixels apart along it, none under the X */
export const WALK: readonly Point[] = (() => {
  const gap = 6.5
  const out: Point[] = []
  let left = 0
  for (let x = 12; x < X_AT; x += 0.1) {
    left -= Math.hypot(0.1, wave(x) - wave(x - 0.1))
    if (left > 0 || Math.hypot(x - X_AT, wave(x) - wave(X_AT)) < 13) continue
    out.push(onSheet(x))
    left = gap
  }
  return out
})()

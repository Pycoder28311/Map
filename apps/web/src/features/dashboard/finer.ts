// Pixel art drawn in bigger pixels, redrawn in the app's (styles/pixelUnit.ts) as big on screen: its slanted edges smoothed as pixel art's are
// (Scale2x: a corner takes its neighbours' colour where they agree), twice over, then sampled down to the size wanted. The desk's things
// (DeskProps.tsx) and the big Create buttons (BigCreateButton.tsx). Pure.

type Grid = string[][]
type Rect = [x: number, y: number, w: number, h: number, fill: string]

function doubled(rows: Grid): Grid {
  const at = (x: number, y: number) => rows[Math.min(rows.length - 1, Math.max(0, y))][Math.min(rows[0].length - 1, Math.max(0, x))]
  return rows.flatMap((row, y) => {
    const [upper, lower]: Grid = [[], []]
    for (let x = 0; x < row.length; x++) {
      const [up, left, right, down, own] = [at(x, y - 1), at(x - 1, y), at(x + 1, y), at(x, y + 1), row[x]]
      const mixed = up !== down && left !== right
      upper.push(mixed && left === up ? left : own, mixed && up === right ? right : own)
      lower.push(mixed && left === down ? left : own, mixed && down === right ? right : own)
    }
    return [upper, lower]
  })
}

/** A grid of pixels (each its colour, or what stands for one), `factor` as many each way */
export function finerGrid(rows: Grid, factor: number): Grid {
  const big = doubled(doubled(rows))
  const [w, h] = [Math.round(rows[0].length * factor), Math.round(rows.length * factor)]
  const from = (n: number, to: number, of: number) => Math.floor(((n + 0.5) * of) / to)
  return Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => big[from(y, h, big.length)][from(x, w, big[0].length)]))
}

/** How far past a drawing's box its rectangles may reach (its pixels; even, so half as many again is whole) */
const PAST = 8

/** A width × height drawing's rectangles (later ones over earlier), `factor` as many pixels each way: a rectangle per run along a row */
export function finerRects(rects: readonly Rect[], width: number, height: number, factor: number): Rect[] {
  if (factor === 1 || rects.length === 0) return [...rects]
  const grid: Grid = Array.from({ length: height + 2 * PAST }, () => Array<string>(width + 2 * PAST).fill(''))
  for (const [x, y, w, h, fill] of rects) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (grid[j + PAST]?.[i + PAST] !== undefined) grid[j + PAST][i + PAST] = fill
  }
  const out: Rect[] = []
  const shift = Math.round(PAST * factor)
  finerGrid(grid, factor).forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      let end = x + 1
      while (end < row.length && row[end] === row[x]) end++
      if (row[x]) out.push([x - shift, y - shift, end - x, 1, row[x]])
      x = end
    }
  })
  return out
}

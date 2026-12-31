import { pixelPaths, type PixelPath } from '../pixelart/pixelPaths'

// The loading hourglass, pixel by pixel: a golden cap at its top and bottom, a glass between them, and dust that is all in the top half at
// 0% and all in the bottom half at 100%, one grain (a pixel) at a time. Drawn by LoadingOverlay.tsx.

// ── The colours ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
const OUTLINE = '#1f1420'
/** The caps, a row each: light on top, dark below */
const GOLD = { shine: '#fff3b8', light: '#ffdd59', base: '#e8b84a', dark: '#9a6f22' }
const GLASS = { wall: '#c9e4ee', shade: '#86aebf', inside: '#2c3a4c', shine: '#ffffff' }
const DUST = ['#f6d58a', '#e9b95f', '#d49a45']
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export const HOURGLASS_W = 27
export const HOURGLASS_H = 43
const MIDDLE = 13
/** Rows of a cap */
const CAP = 6
/** How far the glass's inside reaches from the middle column, from a cap's edge to the neck (the bottom half is the same, upside down) */
const REACH = [7, 8, 8, 8, 8, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0]
/** Rows left empty over the dust of the full top half */
const AIR = 4

const FIRST = CAP
const LAST = HOURGLASS_H - 1 - CAP
/** The neck: the row between the two halves */
const NECK = (HOURGLASS_H - 1) / 2

const reachAt = (y: number) => (y < FIRST || y > LAST ? -1 : REACH[Math.min(y - FIRST, LAST - y)]!)
const inside = (x: number, y: number) => Math.abs(x - MIDDLE) <= reachAt(y)
/** `far`: also across a corner (the glass has no holes where it steps) */
const touches = (test: (x: number, y: number) => boolean, x: number, y: number, far: boolean) =>
  test(x - 1, y) || test(x + 1, y) || test(x, y - 1) || test(x, y + 1) || (far && (test(x - 1, y - 1) || test(x + 1, y - 1) || test(x - 1, y + 1) || test(x + 1, y + 1)))
const isWall = (x: number, y: number) => y >= FIRST && y <= LAST && !inside(x, y) && touches(inside, x, y, true)

const keyOf = (x: number, y: number) => y * HOURGLASS_W + x

/** A half's pixels in the order `rank` gives (lowest first; the same rank: from the middle outward) */
function ordered(from: number, to: number, rank: (x: number, y: number) => number): number[] {
  const cells: { key: number; rank: number; off: number }[] = []
  for (let y = from; y <= to; y++) for (let x = 0; x < HOURGLASS_W; x++) if (inside(x, y)) cells.push({ key: keyOf(x, y), rank: rank(x, y), off: Math.abs(x - MIDDLE) })
  return cells.sort((a, b) => a.rank - b.rank || a.off - b.off).map((c) => c.key)
}

/** The top half's grains in the order they leave: the surface sinks, lowest in the middle */
const LEAVE = ordered(FIRST + AIR, NECK - 1, (x, y) => y + Math.abs(x - MIDDLE) * 0.5)
export const GRAINS = LEAVE.length
/** ...and the bottom half's pixels in the order they fill: a pile, highest in the middle */
const FILL = ordered(NECK + 1, LAST, (x, y) => LAST - y + Math.abs(x - MIDDLE) * 0.6).slice(0, GRAINS)

/** The pixels with dust in them at `percent`, the falling ones not counted */
export function dustAt(percent: number): { top: Set<number>; bottom: Set<number> } {
  const fallen = Math.round((Math.max(0, Math.min(100, percent)) / 100) * GRAINS)
  return { top: new Set(LEAVE.slice(fallen)), bottom: new Set(FILL.slice(0, fallen)) }
}

function capAt(x: number, y: number): string | null {
  // the bottom cap is the top one upside down (its light still on top)
  const top = y < FIRST
  const row = top ? y : HOURGLASS_H - 1 - y
  // a wide plate (rows 0 to 3), and a narrower ring that holds the glass (rows 4 and 5)
  const reach = row === 0 || row === 3 ? 12 : row < 3 ? 13 : 11
  const off = Math.abs(x - MIDDLE)
  if (off > reach) return null
  if (off === reach || row === 0 || row === 3) return OUTLINE
  if (row > 3) return (row === 4) === top ? GOLD.base : GOLD.dark
  if ((row === 1) !== top) return x > MIDDLE + 7 ? GOLD.dark : GOLD.base
  return x >= 4 && x <= 7 ? GOLD.shine : x > MIDDLE + 7 ? GOLD.base : GOLD.light
}

/** The hourglass at `percent` (0 to 100); `frame` counts up while it shows and moves the falling dust */
export function hourglass(percent: number, frame: number): PixelPath[] {
  const { top, bottom } = dustAt(percent)
  const pouring = percent < 100
  const grain = (x: number, y: number) => DUST[(x * 7 + y * 13 + ((x * y) % 5)) % 3]!
  return pixelPaths(HOURGLASS_W, HOURGLASS_H, (x, y) => {
    if (y < FIRST || y > LAST) return capAt(x, y)
    if (inside(x, y)) {
      const key = keyOf(x, y)
      if (top.has(key) || bottom.has(key)) return grain(x, y)
      // the falling thread, with gaps that run down it, and a grain bouncing off the pile
      if (pouring && x === MIDDLE && y >= NECK && (y - frame + 1_000_000) % 4 !== 0) return DUST[(y + frame) % 2]!
      if (pouring && bottom.has(keyOf(x, y + 1)) && x === MIDDLE + [-2, 1, -1, 2][frame % 4]!) return DUST[0]!
      // the light on the glass, down its left side
      if (x === MIDDLE - reachAt(y) + 1 && ((y >= FIRST + 1 && y <= FIRST + 3) || (y >= LAST - 7 && y <= LAST - 5))) return GLASS.shine
      return GLASS.inside
    }
    if (isWall(x, y)) return x > MIDDLE ? GLASS.shade : GLASS.wall
    return touches(isWall, x, y, false) ? OUTLINE : null
  })
}

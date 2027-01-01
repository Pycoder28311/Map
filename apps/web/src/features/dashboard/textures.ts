// The texture of the page behind everything (NightBackdrop.tsx: the Dashboard, articles, projects), a bed of small rocks: see-through
// pixel art over its base colour, drawn from a fixed seed, so it is the same every time.
import { PIXEL, units } from '../../styles/pixelUnit'
import { DRAWN_PIXEL, tile } from './nightBackdrop'

type Tile = { image: string; w: number; h: number }

/** The page's colour, under the tile */
export const TEXTURE_BASE = '#282523'

// The patterns' lengths are in the pixels they were first drawn in (DRAWN_PIXEL px); their pixels on screen are the app's (styles/pixelUnit.ts),
// so a pattern is as big whatever the pixel is
const U = PIXEL
const s = (drawn: number) => units(drawn * DRAWN_PIXEL)

function seeded(start: number) {
  let seed = start
  return () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
}

const wrap = (v: number, size: number) => ((v % size) + size) % size

/** Smooth random patches that continue across a W × H tile's edges: a coarse grid of random values, blended between them (0 to 1) */
function patchesOf(next: () => number, W: number, H: number, cell: number) {
  const cols = W / cell
  const rows = H / cell
  const values = Array.from({ length: cols * rows }, next)
  const at = (cx: number, cy: number) => values[wrap(cy, rows) * cols + wrap(cx, cols)]
  return (x: number, y: number) => {
    const [cx, cy] = [Math.floor(x / cell), Math.floor(y / cell)]
    const [fx, fy] = [x / cell - cx, y / cell - cy]
    const above = at(cx, cy) * (1 - fx) + at(cx + 1, cy) * fx
    const below = at(cx, cy + 1) * (1 - fx) + at(cx + 1, cy + 1) * fx
    return above * (1 - fy) + below * fy
  }
}

/** A pixel's shade as a see-through colour, in a few flat steps: below 0 black, above 0 the `light` colour ('r g b'), 0 nothing ('') */
function shadeColour(shade: number, light: string, k: number): string {
  const step = Math.round(shade / 0.035) * 0.035
  if (step === 0) return ''
  return step < 0 ? `rgb(0 0 0 / ${Math.min(1, -step * k).toFixed(3)})` : `rgb(${light} / ${Math.min(1, step * 0.6 * k).toFixed(3)})`
}

/** A W × H tile's pixels from each one's colour: a path per colour, of the runs of pixels that have it */
function shadesOf(W: number, H: number, colour: (i: number) => string): string {
  const runs = new Map<string, string>()
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; ) {
      const fill = colour(y * W + x)
      let end = x + 1
      while (end < W && colour(y * W + end) === fill) end++
      if (fill) runs.set(fill, `${runs.get(fill) ?? ''}M${x} ${y}h${end - x}v1h${x - end}z`)
      x = end
    }
  }
  return Array.from(runs, ([fill, d]) => `<path fill='${fill}' d='${d}'/>`).join('')
}

/**
 * A bed of small dark rocks, packed close: uneven stones of mixed sizes, each with its own tone, lit on its top left and shaded on its
 * bottom right, with dark gaps between them; lighter and warmer in drifting patches, some stones cracked. `k` is how strong it all is
 */
function pebbles(k: number): Tile {
  const next = seeded(58)
  const W = 240
  const H = 160
  const patches = (cell: number) => patchesOf(next, W, H, cell)
  const [across, down] = [s(W), s(H)]
  const [wide, mid, bendX, bendY] = [patches(20), patches(8), patches(5), patches(5)]

  // One point somewhere in each place of a small grid, about half left out: their neighbours grow, so the sizes are mixed
  const CELL = 6
  const cols = W / CELL
  // (the tile is a whole number of cells wide; its height is the nearest whole number, so a cell is a little taller than wide)
  const rows = Math.floor(H / CELL)
  const cellH = H / rows
  const rocks = Array.from({ length: cols * rows }, () => ({ x: next(), y: next(), tone: next(), warm: next() < 0.4, cracked: next() < 0.12, there: next() > 0.45 }))

  const shade = new Float32Array(across * down)
  const warm = new Uint8Array(across * down)
  for (let Y = 0; Y < down; Y++) {
    for (let X = 0; X < across; X++) {
      const [x, y] = [(X * W) / across, (Y * H) / down]
      // bent a little, so the rocks are not straight-sided
      const px = x + (bendX(x, y) - 0.5) * 4
      const py = y + (bendY(x, y) - 0.5) * 4
      const [col, row] = [Math.floor(px / CELL), Math.floor(py / cellH)]
      let [first, second] = [Infinity, Infinity]
      let [own, ownX, ownY, otherX, otherY] = [rocks[0], 0, 0, 0, 0]
      for (let r = row - 3; r <= row + 3; r++) {
        for (let c = col - 3; c <= col + 3; c++) {
          const rock = rocks[wrap(r, rows) * cols + wrap(c, cols)]
          if (!rock.there) continue
          const [dx, dy] = [px - (c + rock.x) * CELL, py - (r + rock.y) * cellH]
          const distance = Math.hypot(dx, dy)
          if (distance < first) {
            ;[second, otherX, otherY] = [first, ownX, ownY]
            ;[first, own, ownX, ownY] = [distance, rock, dx, dy]
          } else if (distance < second) [second, otherX, otherY] = [distance, dx, dy]
        }
      }
      const i = Y * across + X
      // how far it is from the line halfway to the next rock (even all along the gap, also between two points close together)
      const edge = (second * second - first * first) / (2 * Math.hypot(ownX - otherX, ownY - otherY))
      const side = ownX + ownY
      const worn = wide(x, y) * 0.65 + mid(x, y) * 0.35
      warm[i] = own.warm || worn > 0.58 ? 1 : 0
      if (edge < 0.75) {
        shade[i] = -0.28
        continue
      }
      const rim = edge < 1.9 ? (side < 0 ? 0.08 : -0.1) : side < -1 ? 0.03 : 0
      const crack = own.cracked && Math.abs(ownX - ownY * 0.6) < 0.6 ? -0.14 : 0
      shade[i] = (own.tone - 0.5) * 0.14 + (worn - 0.5) * 0.34 + rim + crack
    }
  }
  const body = shadesOf(across, down, (i) => shadeColour(shade[i], warm[i] ? '204 168 138' : '228 218 208', k))
  return { image: tile(across, down, body), w: across * U, h: down * U }
}

// Drawn once
let drawn: Tile | undefined

/** The CSS of the texture's surface (over TEXTURE_BASE) */
export function textureStyle(): Record<string, string> {
  drawn ??= pebbles(1)
  return { backgroundImage: drawn.image, backgroundRepeat: 'repeat', backgroundSize: `${drawn.w}px ${drawn.h}px` }
}

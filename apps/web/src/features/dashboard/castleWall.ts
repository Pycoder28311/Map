// The Dashboard's sky picture ends at the top of a giant medieval wall seen from far away (SkyHeader.tsx). The wall has no stones of its
// own: the picture is cut away below its outline (its battlements), so its body IS the page's texture (NightBackdrop.tsx), with no
// seam. Over that: the battlements' flat stone, and a little lower the parapet that sticks out on its corbels, with its shadow fading into the rocks. Pure.
import { pixelPaths } from '../../components/ui/pixelart/pixelPaths'
import { PIXEL } from '../../styles/pixelUnit'
import { tile } from './nightBackdrop'
import { TEXTURE_BASE } from './textures'

// ── The sizes to change (in the wall's own pixels: the app's, styles/pixelUnit.ts) ─────────────────────────────────────────────────
/** A battlement and the gap after it; the battlement alone; how tall it is */
const STEP = 6
const MERLON = 4
const MERLON_H = 2
/** The parapet, which sticks out under the battlements: how far under them it starts, its face, then the corbels (small stone
 *  brackets) that hold it */
const DROP = 2
const FACE_H = 3
const CORBEL_H = 2
const CORBEL_STEP = 3
/** The tile: whole battlements across; from a row of sky over the battlements to the picture's foot */
const W = 128 * STEP
const H = 20
/** The row where the battlements start */
const WALL_TOP = 1
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const light = (alpha: number) => `rgb(228 218 208 / ${alpha.toFixed(2)})`
const dark = (alpha: number) => `rgb(0 0 0 / ${alpha.toFixed(2)})`
/** The parapet's stone: the page's colour behind the texture, a little darker (1 is the colour itself, 0.65 as dim as the Dashboard has it) */
const STONE = `#${(TEXTURE_BASE.slice(1).match(/../g) ?? []).map((part) => Math.round(parseInt(part, 16) * 0.85).toString(16).padStart(2, '0')).join('')}`
/** The lip along the parapet's foot, a little lighter, which draws its outline */
const LIP = `#${(TEXTURE_BASE.slice(1).match(/../g) ?? []).map((part) => Math.round(parseInt(part, 16) * 1.15).toString(16).padStart(2, '0')).join('')}`

/** Whether a pixel is the wall's (else it is sky) */
const isWall = (x: number, y: number) => y >= WALL_TOP + MERLON_H || (y >= WALL_TOP && x % STEP < MERLON)

/** The shadow under something that sticks out, `row` rows below it */
const shadowAt = (row: number) => (row >= 0 && row < 5 ? dark(0.55 * (1 - row / 5)) : null)

/** The parapet, `row` counting from where it starts: its stone is flat, the page's own colour (no texture), and
 *  shows by the dark between its corbels and its shadow */
function parapetAt(row: number, x: number): string | null {
  if (row < 0) return null
  const under = row - FACE_H - 1
  if (under < 0) return under === -1 ? LIP : STONE
  if (under < CORBEL_H) {
    // short blunt corbels, with a shallow gap between them
    return x % CORBEL_STEP < CORBEL_STEP - 1 ? STONE : dark(0.45)
  }
  return shadowAt(under - CORBEL_H)
}

/** What is drawn over the wall's outline: a pixel's colour, or null */
function edgeAt(x: number, y: number): string | null {
  if (!isWall(x, y)) return null
  if (!isWall(x, y - 1)) return light(0.32)
  return parapetAt(y - (WALL_TOP + MERLON_H + DROP), x)
}

const paths = (colourAt: (x: number, y: number) => string | null) =>
  pixelPaths(W, H, colourAt)
    .map(({ fill, d }) => `<path fill='${fill}' d='${d}'/>`)
    .join('')

type Wall = { sky: Record<string, string>; edges: Record<string, string> }

// Drawn once
let drawn: Wall | undefined

/** `sky`: the mask of the picture (its foot cut to the wall's outline); `edges`: the lines to put over it, at the same foot */
export function wallStyles(): Wall {
  if (drawn) return drawn
  const [width, height] = [W * PIXEL, H * PIXEL]
  const cut = tile(W, H, paths((x, y) => (isWall(x, y) ? null : '#000')), PIXEL)
  // the cut tile at the foot, and all of the picture above it (a px over the tile's row of sky, so no line shows between them)
  const mask = {
    maskImage: `${cut}, linear-gradient(#000, #000)`,
    maskRepeat: 'repeat-x, no-repeat',
    maskPosition: 'center bottom, center top',
    maskSize: `${width}px ${height}px, 100% calc(100% - ${height - 1}px)`,
  }
  drawn = {
    sky: { ...mask, WebkitMaskImage: mask.maskImage, WebkitMaskRepeat: mask.maskRepeat, WebkitMaskPosition: mask.maskPosition, WebkitMaskSize: mask.maskSize },
    edges: {
      backgroundImage: tile(W, H, paths(edgeAt), PIXEL),
      backgroundRepeat: 'repeat-x',
      backgroundPosition: 'center bottom',
      backgroundSize: `${width}px ${height}px`,
      height: `${height}px`,
    },
  }
  return drawn
}

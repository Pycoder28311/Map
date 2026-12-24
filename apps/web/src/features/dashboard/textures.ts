// The texture packs of the page behind everything (NightBackdrop.tsx: the Dashboard, articles, projects), and which one is picked
// (kept on this device; the Dashboard's buttons: TexturePicker.tsx). To add one: write a function that draws its tile and add a line
// to TEXTURES; its button appears by itself. A tile is see-through pixel art over the pack's base colour, drawn from a fixed seed, so
// it is the same every time.
import { localStore, useLocalStore } from '../../lib/localStore'
import { BACKDROP_PIXEL, rect, tile } from './nightBackdrop'

type Tile = { image: string; w: number; h: number }

export type Texture = {
  /** Its button's text */
  label: string
  /** The page's colour, under the tile */
  base: string
  /** The border under the sky picture: its dark outline, its light top edge, its face */
  edge: [outline: string, light: string, face: string]
  /** Its own border, drawn instead of the plain one in `edge`'s colours */
  ledge?: () => Record<string, string>
  draw: () => Tile
}

// ── The packs: colours and strength to change ────────────────────────────────────────────────────────────────────────────────────
// (the number given to wood(), stone()… is how strong the pattern is: lower is more subtle)
export const TEXTURES = {
  wood: { label: 'Wood', base: '#2e231b', edge: ['#0d0806', '#5a3b24', '#412a19'], draw: () => wood(1.25) },
  stone: { label: 'Stone', base: '#181a22', edge: ['#040507', '#30343f', '#1d2029'], draw: () => stone(1) },
  leather: { label: 'Leather', base: '#2b2420', edge: ['#080605', '#4d4037', '#30271f'], draw: () => leather(1) },
  pebbles: { label: 'Pebbles', base: '#282523', edge: ['#070606', '#48423e', '#2c2826'], draw: () => pebbles(1), ledge: () => stoneLedge() },
} satisfies Record<string, Texture>

export type TextureName = keyof typeof TEXTURES
/** The pack used until one is picked */
const DEFAULT_TEXTURE: TextureName = 'wood'
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const store = localStore<TextureName>('dashboard-texture', DEFAULT_TEXTURE, (raw) =>
  typeof raw === 'string' && Object.hasOwn(TEXTURES, raw) ? (raw as TextureName) : DEFAULT_TEXTURE,
)
export const setTexture = store.set
/** The picked pack's name, followed */
export const useTextureName = (): TextureName => useLocalStore(store, (name) => name)
/** The picked pack, followed */
export const useTexture = (): Texture => TEXTURES[useTextureName()]

const U = BACKDROP_PIXEL

function seeded(start: number) {
  let seed = start
  return () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
}

/**
 * A dark wooden table, faint and see-through (so the base's colour shows through): wide horizontal boards, each with a soft seam under
 * it and its end at a different place from the boards above and below, and low-contrast grain streaks along it; no knots.
 * `k` is how strong it all is
 */
function wood(k: number): Tile {
  const next = seeded(9)
  const W = 128
  const BOARD = 10
  const BOARDS = 4
  const H = BOARD * BOARDS
  const a = (alpha: number) => Math.min(1, alpha * k).toFixed(3)
  // each board's own tone: lighter and darker planks, so they read as boards
  const tones = ['rgb(0 0 0 / 0.04)', 'rgb(255 205 160 / 0.025)', 'rgb(0 0 0 / 0.07)', 'rgb(255 215 170 / 0.04)']
  let body = ''
  for (let b = 0; b < BOARDS; b++) {
    const top = b * BOARD
    // the board's tone, a little different from its neighbours'
    body += rect(0, top, W, BOARD, tones[b].replace(/[\d.]+\)$/, (m) => `${a(parseFloat(m))})`))
    // grain streaks along it, long and faint
    for (let row = top; row < top + BOARD - 1; row++) {
      for (let x = Math.floor(next() * 10); x < W; x += 10 + Math.floor(next() * 18)) {
        const length = Math.min(6 + Math.floor(next() * 18), W - x)
        body += rect(x, row, length, 1, next() < 0.65 ? `rgb(0 0 0 / ${a(0.08)})` : `rgb(255 218 180 / ${a(0.035)})`)
      }
    }
    // the seam under it, and where it ends (its joint with the next board along), staggered from board to board
    body += rect(0, top + BOARD - 1, W, 1, `rgb(0 0 0 / ${Math.min(0.42, 0.22 * k)})`)
    const joint = (b * 53 + 30) % W
    body += rect(joint, top, 1, BOARD - 1, `rgb(0 0 0 / ${Math.min(0.36, 0.18 * k)})`)
  }
  return { image: tile(W, H, body), w: W * U, h: H * U }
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
 * Dark worn rock, abstract: drifting patches of shade in which broken stones can only just be made out (each pixel belongs to the
 * nearest of some scattered points). The joints between them come and go, a few faint cracks run across, and dim moss grows in places. `k` is how strong it all is
 */
function stone(k: number): Tile {
  const next = seeded(41)
  const W = 192
  const H = 120
  const patches = (cell: number) => patchesOf(next, W, H, cell)
  const [wide, fine, bendX, bendY] = [patches(12), patches(3), patches(6), patches(6)]

  // The stones: one point somewhere in each place of a loose grid, some left out (their neighbours grow into bigger stones)
  const COLS = 12
  const ROWS = 10
  const [cw, ch] = [W / COLS, H / ROWS]
  const stones = Array.from({ length: COLS * ROWS }, (_, n) => ({
    x: ((n % COLS) + next()) * cw,
    y: (Math.floor(n / COLS) + next()) * ch,
    tone: next(),
    there: next() > 0.3,
  }))

  // Each pixel's shade: below 0 darker than the base, above 0 lighter
  const shade = new Float32Array(W * H)
  const joint = new Uint8Array(W * H)
  const moss = new Uint8Array(W * H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      // bent a little, so the stones' edges are ragged
      const px = x + (bendX(x, y) - 0.5) * 7
      const py = y + (bendY(x, y) - 0.5) * 7
      let [first, second] = [Infinity, Infinity]
      let own = { tone: 0, dx: 0, dy: 0 }
      const [col, row] = [Math.floor(px / cw), Math.floor(py / ch)]
      for (let r = row - 3; r <= row + 3; r++) {
        for (let c = col - 3; c <= col + 3; c++) {
          const point = stones[wrap(r, ROWS) * COLS + wrap(c, COLS)]
          if (!point.there) continue
          const dx = px - (point.x + Math.floor(c / COLS) * W)
          const dy = py - (point.y + Math.floor(r / ROWS) * H)
          // between a circle and a square: blocky stones, wider than tall
          const [ax, ay] = [Math.abs(dx) * 0.85, Math.abs(dy) * 1.15]
          const distance = Math.max(ax, ay) * 0.7 + (ax + ay) * 0.3
          if (distance < first) {
            second = first
            first = distance
            own = { tone: point.tone, dx, dy }
          } else if (distance < second) second = distance
        }
      }
      const edge = second - first
      const i = y * W + x
      if (edge < 1.5) {
        joint[i] = 1
        // the joint fades in and out along its way: gone in the lighter patches
        shade[i] = -0.2 * Math.max(0, 1.25 - wide(x, y) * 1.7) + (wide(x, y) - 0.5) * 0.3
        moss[i] = wide(x, y) > 0.62 && fine(x, y) > 0.4 ? 1 : 0
        continue
      }
      const lit = own.dx + own.dy < 0
      const rim = edge < 3.2 ? (lit ? 0.02 : -0.05) : 0
      const worn = fine(x, y)
      shade[i] = (own.tone - 0.62) * 0.11 + (wide(x, y) - 0.5) * 0.3 + (worn > 0.7 ? 0.035 : worn < 0.3 ? -0.07 : 0) + rim
      moss[i] = edge < 5 && wide(x, y) > 0.66 && worn > 0.55 ? 1 : 0
    }
  }

  // Cracks: thin wandering lines, their lower side catching a little light
  for (let c = 0; c < 6; c++) {
    let [x, y] = [Math.floor(next() * W), Math.floor(next() * H)]
    const [goX, goY] = [next() < 0.5 ? 1 : -1, next() < 0.5 ? 1 : -1]
    const across = 0.35 + next() * 0.4
    for (let n = 8 + Math.floor(next() * 18); n > 0; n--) {
      const i = wrap(y, H) * W + wrap(x, W)
      const under = wrap(y + 1, H) * W + wrap(x, W)
      if (!joint[i]) shade[i] -= 0.12
      if (!joint[under] && shade[under] > -0.3) shade[under] += 0.02
      if (next() < across) x += goX
      else y += goY
    }
  }

  const body = shadesOf(W, H, (i) =>
    moss[i] ? `rgb(96 128 104 / ${(joint[i] ? 0.16 * k : 0.1 * k).toFixed(3)})` : shadeColour(shade[i], '186 198 232', k),
  )
  return { image: tile(W, H, body), w: W * U, h: H * U }
}

/**
 * Old dark leather, like a worn book's cover: big pieces of hide sewn together with thick dull-gold thread, a pebbled grain that is fine
 * on the flat and coarse along the folds, branching folds with a lit lower lip, and wear: warm rubbed patches with thin scratches.
 * `k` is how strong it all is
 */
function leather(k: number): Tile {
  const next = seeded(77)
  const W = 240
  const H = 160
  const at = (x: number, y: number) => wrap(Math.round(y), H) * W + wrap(Math.round(x), W)
  const patches = (cell: number) => patchesOf(next, W, H, cell)
  const [wide, mid] = [patches(20), patches(8)]
  const shade = new Float32Array(W * H)

  // The folds: lines that wander, thin out along their way and branch. `near` is how close to one each pixel is (0 to 1)
  const near = new Float32Array(W * H)
  const fold = (startX: number, startY: number, startAngle: number, length: number, depth: number) => {
    let [x, y, angle] = [startX, startY, startAngle]
    for (let n = 0; n < length; n++) {
      const strength = depth * Math.min(1, (n + 4) / 12, (length - n) / 18)
      shade[at(x, y)] = Math.min(shade[at(x, y)], -0.34 * strength)
      const lip = at(x, y + 1)
      if (shade[lip] >= 0) shade[lip] = Math.max(shade[lip], 0.16 * strength)
      const REACH = 7
      for (let dy = -REACH; dy <= REACH; dy++) {
        for (let dx = -REACH; dx <= REACH; dx++) {
          const close = (1 - Math.hypot(dx, dy) / REACH) * strength
          const i = at(x + dx, y + dy)
          if (close > near[i]) near[i] = close
        }
      }
      if (depth > 0.5 && n > 10 && next() < 0.035) fold(x, y, angle + (next() < 0.5 ? 0.7 : -0.7), 14 + next() * 22, depth * 0.65)
      angle += (next() - 0.5) * 0.42
      x += Math.cos(angle)
      y += Math.sin(angle)
    }
  }
  for (const [x, y, angle] of [[0.08, 0.5, 0.3], [0.5, 0.1, 0.9], [0.62, 0.72, -0.35], [0.9, 0.36, 2.2]]) {
    fold(x * W, y * H, angle, 55 + next() * 35, 1)
  }

  // The grain: pebbles of one size, each pixel in the nearest one; lit on their top left, a dark crease between them
  const pebbled = (cell: number) => {
    const [cols, rows] = [W / cell, H / cell]
    const pebbles = Array.from({ length: cols * rows }, () => ({ x: next(), y: next(), tone: next() }))
    return (x: number, y: number) => {
      const [col, row] = [Math.floor(x / cell), Math.floor(y / cell)]
      let [first, second] = [Infinity, Infinity]
      let own = { tone: 0, side: 0 }
      for (let r = row - 2; r <= row + 2; r++) {
        for (let c = col - 2; c <= col + 2; c++) {
          const pebble = pebbles[wrap(r, rows) * cols + wrap(c, cols)]
          const [dx, dy] = [x - (c + pebble.x) * cell, y - (r + pebble.y) * cell]
          const distance = Math.hypot(dx, dy)
          if (distance < first) {
            second = first
            first = distance
            own = { tone: pebble.tone, side: dx + dy }
          } else if (distance < second) second = distance
        }
      }
      return (second - first < 0.9 ? -0.13 : own.side < -1 ? 0.06 : own.side > 2 ? -0.05 : 0) + (own.tone - 0.5) * 0.03
    }
  }
  const [fine, coarse] = [pebbled(4), pebbled(8)]
  const rubbed = new Uint8Array(W * H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x
      const worn = wide(x, y) * 0.65 + mid(x, y) * 0.35
      const grain = near[i] > 0.25 ? coarse(x, y) * 1.5 : fine(x, y)
      // rubbed smooth: the grain flatter, the colour lighter and warmer
      rubbed[i] = worn > 0.56 ? 1 : 0
      shade[i] += grain * (1.4 - worn) + (worn - 0.5) * 0.36
    }
  }

  // Scratches: short thin light lines
  for (let n = 0; n < 11; n++) {
    let [x, y] = [next() * W, next() * H]
    const angle = 0.5 + (next() - 0.5) * 1.4
    for (let left = 5 + next() * 13; left > 0; left--) {
      shade[at(x, y)] += 0.13
      x += Math.cos(angle)
      y += Math.sin(angle)
    }
  }

  // The seams: one across and one down from it, a little uneven; a dark groove, the hide swelling beside it, the thread along it
  const thread = new Uint8Array(W * H)
  const acrossAt = (x: number) => Math.round(0.28 * H + 2.4 * Math.sin((2 * Math.PI * x) / W) + 1.2 * Math.sin((2 * Math.PI * 3 * x) / W + 1))
  const downAt = (y: number) => Math.round(0.36 * W + 2.4 * Math.sin((2 * Math.PI * y) / H + 2) + 1.2 * Math.sin((2 * Math.PI * 2 * y) / H))
  /** One step of a seam: `n` along it, `put` gives the pixel so many pixels to its side */
  const seam = (n: number, put: (side: number) => number) => {
    shade[put(0)] = -0.5
    shade[put(1)] = Math.max(shade[put(1)], 0) + 0.09
    shade[put(-1)] -= 0.12
    for (const side of [-4, 4]) {
      // stitches 5 long, 3 apart; a dark hole at each end and a shadow beside them
      const step = n % 8
      if (step < 5) thread[put(side)] = step === 0 || step === 4 ? 1 : 2
      else shade[put(side)] = step === 6 ? shade[put(side)] : -0.42
      if (step < 5) shade[put(side + 1)] = -0.34
    }
  }
  for (let x = 0; x < W; x++) seam(x, (side) => at(x, acrossAt(x) + side))
  // (it starts and ends at the seam across, the tile's height further down)
  for (let y = acrossAt(downAt(0)) + 6; y < acrossAt(downAt(0)) + H - 5; y++) seam(y, (side) => at(downAt(y) + side, y))

  const body = shadesOf(W, H, (i) => {
    if (thread[i]) return `rgb(${thread[i] === 2 ? '196 152 88' : '150 110 62'} / ${Math.min(1, 0.5 * k).toFixed(3)})`
    return shadeColour(shade[i], rubbed[i] ? '214 150 96' : '236 214 190', k)
  })
  return { image: tile(W, H, body), w: W * U, h: H * U }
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
  const [wide, mid, bendX, bendY] = [patches(20), patches(8), patches(5), patches(5)]

  // One point somewhere in each place of a small grid, about half left out: their neighbours grow, so the sizes are mixed
  const CELL = 6
  const cols = W / CELL
  // (the tile is a whole number of cells wide; its height is the nearest whole number, so a cell is a little taller than wide)
  const rows = Math.floor(H / CELL)
  const cellH = H / rows
  const rocks = Array.from({ length: cols * rows }, () => ({ x: next(), y: next(), tone: next(), warm: next() < 0.4, cracked: next() < 0.12, there: next() > 0.45 }))

  const shade = new Float32Array(W * H)
  const warm = new Uint8Array(W * H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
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
      const i = y * W + x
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
  const body = shadesOf(W, H, (i) => shadeColour(shade[i], warm[i] ? '204 168 138' : '228 218 208', k))
  return { image: tile(W, H, body), w: W * U, h: H * U }
}

/** A castle wall's coping: one row of long cut stones of different lengths, lit along the top, with dark joints between them and a
 *  shadow on what is below */
function stoneLedge(): Record<string, string> {
  const next = seeded(31)
  const [W, H, PIXEL] = [480, 8, 2]
  const JOINT = '#070606'
  let body = rect(0, 0, W, H, JOINT)
  for (let x = 0; x < W; ) {
    // the last one takes what is left of the tile, so that it repeats without a sliver
    const length = W - x < 56 ? W - x : 20 + Math.floor(next() * 24)
    const w = length - 1
    body += rect(x, 1, w, 1, '#514b46') + rect(x, 2, w, 4, '#36312e') + rect(x, 6, w, 1, '#221f1d')
    // each stone a little lighter or darker
    const tone = next() - 0.5
    body += rect(x, 1, w, 6, tone < 0 ? `rgb(0 0 0 / ${(-tone * 0.4).toFixed(3)})` : `rgb(228 218 208 / ${(tone * 0.06).toFixed(3)})`)
    // its light left side and dark right one, and its corners worn off
    body += rect(x, 2, 1, 4, 'rgb(228 218 208 / 0.06)') + rect(x + w - 1, 2, 1, 4, 'rgb(0 0 0 / 0.3)')
    for (const [cx, cy] of [[x, 1], [x + w - 1, 1], [x, 6], [x + w - 1, 6]]) body += rect(cx, cy, 1, 1, JOINT)
    // pits and chips on its face
    for (let n = Math.floor(length / 6); n > 0; n--) {
      body += rect(x + 2 + Math.floor(next() * (w - 5)), 2 + Math.floor(next() * 4), 1 + Math.floor(next() * 2), 1, next() < 0.65 ? 'rgb(0 0 0 / 0.28)' : 'rgb(228 218 208 / 0.08)')
    }
    // now and then a crack down from the top
    if (next() < 0.3) {
      const cx = x + 4 + Math.floor(next() * (w - 8))
      body += rect(cx, 1, 1, 2, JOINT) + rect(cx + 1, 3, 1, 2, 'rgb(0 0 0 / 0.45)')
    }
    x += length
  }
  return {
    backgroundImage: tile(W, H, body, PIXEL),
    backgroundRepeat: 'repeat-x',
    backgroundSize: `${W * PIXEL}px ${H * PIXEL}px`,
    height: `${H * PIXEL}px`,
    boxShadow: '0 4px 0 rgb(0 0 0 / 0.45), 0 8px 0 rgb(0 0 0 / 0.2)',
  }
}

/** The tiles drawn so far: each pack's is drawn once */
const drawn = new Map<Texture, Tile>()

/** The CSS of a pack's surface (over its base colour) */
export function textureStyle(texture: Texture): Record<string, string> {
  const t = drawn.get(texture) ?? texture.draw()
  drawn.set(texture, t)
  return { backgroundImage: t.image, backgroundRepeat: 'repeat', backgroundSize: `${t.w}px ${t.h}px` }
}

/** The border under the sky picture: one pixel of it on screen (px), and how tall it is in them */
const EDGE_PIXEL = 2
const EDGE_ROWS = 5

/** A plain ledge of the pack's material between two dark lines, a slightly lighter top edge: the Dashboard's border under its sky picture */
export function edgeStyle(texture: Texture): Record<string, string> {
  if (texture.ledge) return texture.ledge()
  const [outline, light, face] = texture.edge
  const stop = (row: number) => `${row * EDGE_PIXEL}px`
  return {
    backgroundImage: `linear-gradient(${outline} 0 ${stop(1)}, ${light} 0 ${stop(2)}, ${face} 0 ${stop(4)}, ${outline} 0)`,
    height: stop(EDGE_ROWS),
    boxShadow: `0 ${EDGE_PIXEL}px 0 rgb(0 0 0 / 0.4)`,
  }
}

import { seededRandom } from '../../../lib/seededRandom'

// The arcane map of the page that doesn't exist (components/WrongPath.tsx), drawn once in pixels: old parchment in a few tones mixed in a
// 4 × 4 dither (as 16-bit games did), lightest in the middle, where the words are, and dark at its torn edge; mountains, a wood, a lake, a
// keep, and a magic circle in ink. The path itself (WALK) and the X at its end are not in the picture: they are animated over it.

/** Its size in its own pixels */
export const MAP_W = 160
export const MAP_H = 104

// ── The colours to change ────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** The parchment, dark to light */
const PAPER = ['#2b2030', '#46323a', '#664a41', '#866549', '#a58258', '#c0a06f', '#d6bb8a', '#e6d2a6']
const INK: Record<string, string> = {
  K: '#2a1a26', // outline
  D: '#4d3340', // shade
  M: '#7d6470', // stone
  L: '#b7a3a0', // stone in the light
  W: '#eee3cf', // snow
  G: '#2f4a3c', // leaves in the shade
  H: '#4f7350', // leaves
  B: '#2f4766', // water
  C: '#4f7696', // water in the light
  V: '#6b4a9e', // magic
  P: '#a884dc', // magic, bright
  R: '#8c3b34', // roof
}
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const MOUNTAIN = [
  '.........K..........',
  '........KWK.........',
  '.......KWWDK........',
  '......KWWLDDK.......',
  '.....KWLWLDMDK......',
  '....KLLLLMDDMDK.....',
  '...KLLMLLMDDDMDK....',
  '..KLLMLLMMDDDDMDK...',
  '.KLLMLLLMMDDMDDDDK..',
  'KLLMLLLMMMDDDMDDDDK.',
]
const TREE = ['...K...', '..KHK..', '.KHHGK.', '.KHGGK.', 'KHHHGGK', 'KHHGGGK', '.KKDKK.', '...D...']
const KEEP = [
  '......K......',
  '.....KVK.....',
  '.....KVPV....',
  '.....KRK.....',
  '....KRRRK....',
  '...KRRRRRK...',
  '....KLMDK....',
  'K.K.KLPDK.K.K',
  'KLKLKLPDKMKDK',
  'KLLLLLMDDDDDK',
  '.KLMLLMDDMDK.',
  '.KLLLKKKDDDK.',
  '.KLMLKKKDMDK.',
  'KKKKKKKKKKKKK',
]
const HUT = ['....K....', '...KRK...', '..KRRRK..', '.KRRRRRK.', 'KKLLLMDKK', '.KLKKMDK.', '.KLKKMDK.', '.KKKKKKK.']

/** The 4 × 4 dither: where each pixel of a square turns to the next tone (0 to 1) */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)

type Point = readonly [x: number, y: number]

/** Where the path goes: from the hut, round the words, to the X */
const STOPS: readonly Point[] = [[24, 86], [36, 78], [30, 62], [22, 48], [36, 36], [58, 30], [80, 33], [102, 27], [124, 33], [138, 46], [134, 62], [120, 70], [126, 84]]
/** The X's middle: the end of the path */
export const X_MARK: Point = STOPS[STOPS.length - 1]!

/** The path's dashes, in the order they are walked: points about `gap` pixels apart on a smooth curve through STOPS */
export const WALK: readonly Point[] = (() => {
  const gap = 5
  const out: Point[] = []
  let left = 0
  let last = STOPS[0]!
  for (let i = 0; i < STOPS.length - 1; i++) {
    const [a, b, c, d] = [STOPS[Math.max(0, i - 1)]!, STOPS[i]!, STOPS[i + 1]!, STOPS[Math.min(STOPS.length - 1, i + 2)]!]
    // Catmull-Rom
    const at = (t: number, k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)
    for (let t = 0; t < 1; t += 0.02) {
      const p: Point = [at(t, 0), at(t, 1)]
      left -= Math.hypot(p[0] - last[0], p[1] - last[1])
      last = p
      // (none under the X)
      if (left > 0 || Math.hypot(p[0] - X_MARK[0], p[1] - X_MARK[1]) < 8) continue
      out.push([Math.round(p[0]), Math.round(p[1])])
      left = gap
    }
  }
  return out
})()

/** The picture: for each colour, an SVG path of its pixels */
export function wrongPathMap(): { fill: string; d: string }[] {
  const next = seededRandom('wrong-path')
  const grid: (string | null)[][] = Array.from({ length: MAP_H }, () => Array<string | null>(MAP_W).fill(null))

  // How far each edge is worn in, walking along it
  const worn = (length: number) => {
    let depth = 2
    return Array.from({ length }, () => {
      const roll = next()
      if (roll < 0.16) depth = Math.max(0, depth - 1)
      else if (roll > 0.84) depth = Math.min(4, depth + 1)
      return depth
    })
  }
  const [top, bottom, left, right] = [worn(MAP_W), worn(MAP_W), worn(MAP_H), worn(MAP_H)]
  const onPaper = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < MAP_W && y < MAP_H && y >= top[x]! && y < MAP_H - bottom[x]! && x >= left[y]! && x < MAP_W - right[y]!

  // Soft stains: random values on a wide grid, blended between
  const CELL = 13
  const cols = Math.ceil(MAP_W / CELL) + 2
  const noise = Array.from({ length: cols * (Math.ceil(MAP_H / CELL) + 2) }, () => next())
  const smooth = (t: number) => t * t * (3 - 2 * t)
  const stain = (x: number, y: number) => {
    const [cx, cy] = [Math.floor(x / CELL), Math.floor(y / CELL)]
    const [tx, ty] = [smooth(x / CELL - cx), smooth(y / CELL - cy)]
    const v = (i: number, j: number) => noise[(cy + j) * cols + cx + i]!
    return (v(0, 0) * (1 - tx) + v(1, 0) * tx) * (1 - ty) + (v(0, 1) * (1 - tx) + v(1, 1) * tx) * ty
  }
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      if (!onPaper(x, y)) continue
      const edge = Math.min(x, y, MAP_W - 1 - x, MAP_H - 1 - y)
      // the pool of light round the words
      const light = Math.max(0, 1 - Math.hypot((x - MAP_W / 2) / 74, (y - MAP_H / 2) / 44))
      const tone = 3.3 + light * 4 + (stain(x, y) - 0.5) * 1.8 - Math.max(0, 7 - edge) * 0.32
      const floor = Math.floor(tone)
      const index = floor + (tone - floor > BAYER[(y % 4) * 4 + (x % 4)]! ? 1 : 0)
      const rim = !onPaper(x - 1, y) || !onPaper(x + 1, y) || !onPaper(x, y - 1) || !onPaper(x, y + 1)
      grid[y]![x] = rim ? INK.K! : PAPER[Math.max(0, Math.min(PAPER.length - 1, index))]!
    }
  }

  const dot = (x: number, y: number, colour: string) => {
    if (onPaper(Math.round(x), Math.round(y))) grid[Math.round(y)]![Math.round(x)] = INK[colour]!
  }
  const stamp = (rows: readonly string[], x: number, y: number) =>
    rows.forEach((row, j) => [...row].forEach((letter, i) => letter !== '.' && dot(x + i, y + j, letter)))
  const ring = (cx: number, cy: number, r: number, colour: string, every = 1) => {
    const steps = Math.round(r * 8)
    for (let i = 0; i < steps; i += every) dot(cx + Math.cos((i / steps) * 2 * Math.PI) * r, cy + Math.sin((i / steps) * 2 * Math.PI) * r, colour)
  }
  const line = (x0: number, y0: number, x1: number, y1: number, colour: string) => {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))
    for (let i = 0; i <= steps; i++) dot(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, colour)
  }

  // The magic circle, top left: two rings, runes between them, a triangle round an eye
  const [mx, my] = [20, 21]
  ring(mx, my, 13, 'V')
  ring(mx, my, 9, 'V')
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 2 * Math.PI
    dot(mx + Math.cos(a) * 11, my + Math.sin(a) * 11, 'P')
  }
  const tip = (i: number): Point => [mx + Math.sin((i * 2 * Math.PI) / 3) * 8, my - Math.cos((i * 2 * Math.PI) / 3) * 8]
  for (let i = 0; i < 3; i++) line(...tip(i), ...tip(i + 1), 'V')
  ring(mx, my, 2, 'P')

  // The lake, bottom middle: its shore, waves in the light
  for (let y = -7; y <= 7; y++) {
    for (let x = -16; x <= 16; x++) {
      const r = Math.hypot(x / 15, y / 6) + (stain(x + 60, y + 60) - 0.5) * 0.3
      if (r < 1) dot(62 + x, 86 + y, r > 0.84 ? 'K' : (x + y * 5 + 200) % 11 < 3 && y % 2 === 0 ? 'C' : 'B')
    }
  }
  // (back to front)
  stamp(MOUNTAIN, 66, 7)
  stamp(MOUNTAIN, 92, 8)
  stamp(MOUNTAIN, 49, 10)
  stamp(MOUNTAIN, 78, 13)
  for (const [x, y] of [[88, 76], [97, 74], [105, 78], [83, 82], [92, 83], [101, 85], [110, 86], [38, 88], [144, 66], [149, 71], [142, 75], [8, 60], [13, 65]] as const) stamp(TREE, x, y)
  stamp(KEEP, 137, 10)
  stamp(HUT, 12, 81)

  // One path a colour: each run of it along a row is a rectangle
  const paths = new Map<string, string>()
  grid.forEach((row, y) => {
    for (let x = 0; x < MAP_W; ) {
      const fill = row[x]
      let end = x + 1
      while (end < MAP_W && row[end] === fill) end++
      if (fill) paths.set(fill, `${paths.get(fill) ?? ''}M${x} ${y}h${end - x}v1h-${end - x}z`)
      x = end
    }
  })
  return [...paths].map(([fill, d]) => ({ fill, d }))
}

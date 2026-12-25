// Where the desk objects go in the navbar's pixel strip (DeskStrip.tsx), for a strip `cols` × `rows` pixels. Pure and deterministic
// (deskLayout.test.ts): the three objects are spread over the strip's width.

/** The tones of a sprite's pixels: `k` is the faint ink, `w` an even fainter fill (DeskStrip.tsx, --desk-color and --desk-soft in tokens.css) */
export const TONES = { k: 'ink', w: 'soft' } as const
export type Tone = (typeof TONES)[keyof typeof TONES]

/** Things to create with, each a sprite of pixels (the `.` is empty): a compass, a protractor, a pencil */
export const SPRITES: string[][] = [
  ['.......kkk.......', '.......k.k.......', '.......kkk.......', '.....kkkkkkk.....', '...kkkwwkwwkkk...', '..kkwwwwwwwwwkk..', '.kkwwwwwwwwwwwkk.', '.kwwwwwwwwwkwwwk.', 'kkwwwwwwwwkkwwwkk', 'kwwwwwwwwkkwwwwwk', 'kwwwwwwwkkkwwwwwk', 'kkwwwwwwkkwwwwwkk', 'kwwwwwwkkwwwwwwwk', 'kwwwwwkkwwwwwwwwk', 'kkwwwwkwwwwwwwwkk', '.kwwwkwwwwwwwwwk.', '.kkwwwwwwwwwwwkk.', '..kkwwwwwwwwwkk..', '...kkkwwkwwkkk...', '.....kkkkkkk.....'],
  ['........kkkkkkk........', '......kkkkwkwkkkk......', '....kkkwkkwkwkkwkkk....', '...kkkkkkwkkkwkwkkkk...', '..kkwkkkwwwkwwwkkkwkk..', '..kkkwwkkwwwwwkkwwkkk..', '.kkkkwwwwwwwwwwwwwkkkk.', '.kwkkkwwwwwwwwwwwkkkwk.', 'kkkkwkwwwwwwwwwwwkwkkkk', 'kkkwwwwwwwwwwwwwwwwwkkk', 'kwwkwwwwwwwwwwwwwwwkwwk', 'kkkkkkkkkkkkkkkkkkkkkkk', 'kwwwwwwwwwwkwwwwwwwwwwk', 'kkkkkkkkkkkkkkkkkkkkkkk'],
  ['................kkkkk...', '................kwwwk...', '...............kwwwk....', '..............kwwwk.....', '.............kwwwk......', '............kwwwk.......', '...........kkkkk........', '..........kwwwk.........', '.........kwwwk..........', '........kwwwk...........', '.......kwwwk............', '......kwwwk.............', '.....kwwwk..............', '....kwwwk...............', '....kwk.................', '....kk..................', '...k....................'],
]

/** A pixel of the strip */
export type Pixel = { x: number; y: number }
/** One desk object: its pixels by tone and how far it is turned (degrees) */
export type DeskObject = Record<Tone, Pixel[]> & { angle: number }

/** The turn of each object: a little, to either side (degrees) */
const TURN = { min: 4, max: 9 }


/** A fast seeded random generator (mulberry32): the same seed always gives the same numbers */
function random(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function deskLayout(cols: number, rows: number, seed = 11): DeskObject[] {
  const objects: DeskObject[] = []

  // The objects spread evenly along the strip, each at a height of its own and some turned around
  const next = random(seed)
  SPRITES.forEach((sprite, n) => {
    const flip = next() < 0.5
    const height = sprite.length
    const width = sprite[0].length
    const x = Math.max(0, Math.floor(((n + 0.5) * cols) / SPRITES.length - width / 2))
    const y = rows > height ? Math.floor(next() * (rows - height)) : 0
    const object: DeskObject = {
      ink: [],
      soft: [],
      angle: (next() < 0.5 ? -1 : 1) * (TURN.min + next() * (TURN.max - TURN.min)),
    }
    // Two draws that once set a shake's pace: kept, so the objects after this one stay where they have been put
    next()
    next()
    sprite.forEach((line, dy) => {
      for (let dx = 0; dx < width; dx++) {
        const code = line[flip ? width - 1 - dx : dx]
        if (code === '.') continue
        if (x + dx < cols && y + dy < rows) object[TONES[code as keyof typeof TONES]].push({ x: x + dx, y: y + dy })
      }
    })
    objects.push(object)
  })
  return objects
}

/** The pixels as one SVG path: each horizontal run of pixels is one rectangle */
export function pathOf(pixels: Pixel[]): string {
  const byRow = new Map<number, number[]>()
  for (const { x, y } of pixels) byRow.set(y, [...(byRow.get(y) ?? []), x])
  let d = ''
  for (const [y, xs] of byRow) {
    xs.sort((a, b) => a - b)
    for (let i = 0; i < xs.length;) {
      let end = i
      while (end + 1 < xs.length && xs[end + 1] <= xs[end] + 1) end++
      const from = xs[i]
      const to = xs[end]
      d += `M${from} ${y}h${to - from + 1}v1h-${to - from + 1}z`
      i = end + 1
    }
  }
  return d
}

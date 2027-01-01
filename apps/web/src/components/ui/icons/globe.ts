// The app's logo: a vintage globe (blue oceans, green land) on a brass stand, in pixel art (26×31 pixels). Each letter of ROWS is a pixel of PALETTE; `.` is empty.
// Drawn by GlobeLogo.tsx.
export const PALETTE: Record<string, string> = {
  G: '#4a9a30',
  M: '#a98530',
  N: '#7a5e1e',
  P: '#2f7a2f',
  R: '#3f8a2e',
  T: '#6aae3f',
  Y: '#9cc85a',
  a: '#a5dcf5',
  b: '#6bbcea',
  c: '#4797d6',
  g: '#6dbb45',
  k: '#a6d96a',
  m: '#d6b24f',
  o: '#1f4e79',
  p: '#3f8f3a',
  r: '#5fae3a',
  t: '#8ed05a',
  w: '#eefaff',
  y: '#c4e27c',
}

export const ROWS = [
  '.............mmmm.........',
  '.......ooooooooommm.......',
  '.....ooaaaabbaaaoomm......',
  '....owwatkkkpppaaao.mm....',
  '...oawattkkkppTTTako.m....',
  '..oawaattgkyypTTaakkomm...',
  '.oaaaaagggyyyyaaabbkkomm..',
  '.oaaaaaaaaabbaaabbbkpo.m..',
  'oaaaaaaGyyypppgayyrppPom..',
  'oaaaaaGGyyypppggyyrrpPomm.',
  'oaaaaGGGGyypprggYYrrTTo.m.',
  'oaaaaGGGgPPPrrrrbYYcTTo.M.',
  'obbbbGgggPPPyrrcccYcTco.M.',
  'obbbbbbgggPPyyyccccccco.M.',
  'oaaaaaaaggkkyyyccccccco.M.',
  'oaaaaaaaakkkkyccccccccoMM.',
  'oaaaaaaabGkkkkccRRccccoM..',
  '.oaaaaabbGGGGGcccRccco.M..',
  '.oaaabbbbbGGGccccccccoMM..',
  '..obbbbbbbGGGccccccco.M...',
  '...obbbbcccGccccccco.MM...',
  '....obbccccccccccco.MM....',
  '.....oocccccccccoo.MM.....',
  '.......oocccccoo.MMM......',
  '.........ooooo.MMM........',
  '...........MMMMM..........',
  '...........mM.............',
  '...........mM.............',
  '........mmmmmmmm..........',
  '.......MMMMMMMMMM.........',
  '........NNNNNNNN..........',
]

/** The land's letters. The rest inside the outline (`o`) is sea, whose shades are the light on the globe: they stay where they are as it spins */
const LAND = 'GPRTYgkprty'

/** Each row's inside (from, to: its pixels between the outline's), and its sea alone: under the land, the shade of the nearest sea */
const INSIDES = ROWS.map((row) => {
  const match = /^(\.*o+)([^.o]+)o/.exec(row)
  if (!match) return null
  const from = match[1].length
  const width = match[2].length
  const sea = [...match[2]].map((_, x, all) => {
    for (let d = 0; d < width; d++) for (const at of [x - d, x + d]) if (all[at] && !LAND.includes(all[at])) return all[at]
    return 'c'
  })
  return { from, width, sea }
})

/**
 * The drawing with the globe spun by `turn` (1: a whole turn) round its upright axis: what is at its left comes to the front, what is at its
 * right goes to the back. Its far side, which the drawing does not have, is the near one seen from behind. 0 and 1 are the drawing itself
 */
export function spunGlobe(turn: number): string[] {
  if (Number.isInteger(turn)) return ROWS
  return ROWS.map((row, y) => {
    const inside = INSIDES[y]
    if (!inside) return row
    const { from, width, sea } = inside
    const pixels = [...row]
    for (let x = 0; x < width; x++) {
      // from the pixel to its longitude, back by the turn, and to where that longitude is in the drawing
      const longitude = Math.asin(((x + 0.5) / width) * 2 - 1) - turn * 2 * Math.PI
      // (on the far side the rows wave up and down, so that the land at the drawing's rims has coasts there, not straight bands)
      const wave = Math.round(4 * Math.min(0, Math.cos(longitude)) * Math.sin(longitude * 5))
      const at = INSIDES[y + wave] ? y + wave : y
      const { from: start, width: size } = INSIDES[at]!
      const source = ROWS[at][start + Math.min(size - 1, Math.floor(((Math.sin(longitude) + 1) / 2) * size))]
      pixels[from + x] = LAND.includes(source) ? source : sea[x]
    }
    return pixels.join('')
  })
}

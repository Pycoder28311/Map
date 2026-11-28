import { seededRandom } from '../../../lib/seededRandom'

// A folder's Dashboard card, in pixel art: a simple wooden file folder seen from the front. One shape, a tab on its top left (where its
// name is written) and the body under it, outlined in dark brown with its corners cut by a pixel; warm wood with a few grain streaks,
// lit along its top rows and shaded along its bottom row; in the body a darker recessed tray, where the folder's items lie. No planks
// or nails (that is the map's frame): its own look. FOLDER_SIZE × FOLDER_SIZE pixels of 3.75px, the cards' pixel (240px).

// ── The colours to change ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export const FOLDER = {
  outline: '#1c1009',
  wood: '#8b5a2e',
  grainDark: '#7a4d26',
  grainLight: '#9b6736',
  lit: '#b07842',
  shade: '#623d1d',
  /** the tray: its floor, its grain, and its rim (its top and left in shadow, its bottom and right catching the light) */
  tray: '#4a2e18',
  trayGrain: '#432914',
  trayShadow: '#2c1a0d',
  trayLip: '#a06a38',
  /** the name on the tab */
  ink: '#f1e2c4',
} as const
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export const FOLDER_SIZE = 64
/** The tab: from the left edge, this many pixels wide, this many tall (the body starts below its last row but one) */
export const FOLDER_TAB = { w: 36, h: 9 } as const
const BODY_TOP = FOLDER_TAB.h - 2
/** The tray inside the body (its rim included): where the items go */
export const FOLDER_TRAY = { x: 4, y: BODY_TOP + 5, w: FOLDER_SIZE - 8, h: FOLDER_SIZE - (BODY_TOP + 5) - 4 } as const

type Rect = [x: number, y: number, w: number, h: number, fill: string]
const LAST = FOLDER_SIZE - 1

/** Whether (x, y) is inside the folder's shape: the tab or the body, their corners cut by a pixel */
function inside(x: number, y: number): boolean {
  if (x < 0 || y < 0 || x > LAST || y > LAST) return false
  const tab = x < FOLDER_TAB.w && y < FOLDER_TAB.h
  const body = y >= BODY_TOP
  if (!tab && !body) return false
  // the cut corners: the tab's two top ones, the body's top right one and its two bottom ones
  const corner = (cx: number, cy: number) => x === cx && y === cy
  return !(corner(0, 0) || corner(FOLDER_TAB.w - 1, 0) || corner(LAST, BODY_TOP) || corner(0, LAST) || corner(LAST, LAST))
}

const inTray = (x: number, y: number) =>
  x >= FOLDER_TRAY.x && x < FOLDER_TRAY.x + FOLDER_TRAY.w && y >= FOLDER_TRAY.y && y < FOLDER_TRAY.y + FOLDER_TRAY.h

/** The folder's pixels; each folder has its own grain (its id is the seed) */
export function folderPixels(seed: string): Rect[] {
  const next = seededRandom(`${seed}:folder`)
  // a grain colour for each pixel along each row, in streaks
  const grain = (base: string, dark: string, light: string) =>
    Array.from({ length: FOLDER_SIZE }, () => {
      const line: string[] = []
      while (line.length < FOLDER_SIZE) {
        const roll = next()
        const colour = roll < 0.1 ? dark : roll < 0.16 ? light : base
        const length = colour === base ? 5 + Math.floor(next() * 12) : 2 + Math.floor(next() * 6)
        for (let i = 0; i < length; i++) line.push(colour)
      }
      return line
    })
  const wood = grain(FOLDER.wood, FOLDER.grainDark, FOLDER.grainLight)
  const tray = grain(FOLDER.tray, FOLDER.trayGrain, FOLDER.trayGrain)

  const colourAt = (x: number, y: number): string | null => {
    if (!inside(x, y)) return null
    if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) return FOLDER.outline
    if (inTray(x, y)) {
      const t = FOLDER_TRAY
      if (y === t.y || x === t.x) return FOLDER.trayShadow
      if (y === t.y + t.h - 1 || x === t.x + t.w - 1) return FOLDER.trayLip
      return tray[y][x]
    }
    if (!inside(x, y - 2)) return FOLDER.lit
    if (!inside(x, y + 2)) return FOLDER.shade
    return wood[y][x]
  }

  const rects: Rect[] = []
  for (let y = 0; y < FOLDER_SIZE; y++) {
    let run: Rect | null = null
    for (let x = 0; x < FOLDER_SIZE; x++) {
      const colour = colourAt(x, y)
      if (run && colour === run[4]) run[2]++
      else {
        if (run) rects.push(run)
        run = colour ? [x, y, 1, 1, colour] : null
      }
    }
    if (run) rects.push(run)
  }
  return rects
}

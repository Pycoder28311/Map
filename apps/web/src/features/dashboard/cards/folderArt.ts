import { seededRandom } from '../../../lib/seededRandom'
import { scaled, units } from '../../../styles/pixelUnit'
import { CARD_H, CARD_W } from './cardStyles'
import { PLATE, woodPlate } from './mapFrame'

// A folder's Dashboard card, in pixel art: a wooden file folder seen from the front. Its name is on a wooden plate at its top left, the same as a map's
// buttons (mapFrame.ts woodPlate), like its ⋯ at the right (CardMenu.tsx); a pixel under them the body, all of it the dark floor where the folder's
// items lie, with no edges of its own. FOLDER_W × FOLDER_H pixels of the app's pixel (styles/pixelUnit.ts): the card's size.

// ── The colours to change ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export const FOLDER = {
  /** the body: its floor and its grain */
  tray: '#2d2116',
  trayGrain: '#281d13',
  /** the name on its plate */
  ink: '#f1e2c4',
} as const
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

export const FOLDER_W = units(CARD_W)
export const FOLDER_H = units(CARD_H)
/** The name's plate, at the top left: this many pixels wide, as tall as the ⋯'s */
export const FOLDER_TAB = { w: scaled(38) + 1, h: PLATE } as const
/** A map's name plate (WoodSign): wider, it hangs alone under the frame */
export const MAP_SIGN = { w: scaled(50) + 1, h: PLATE } as const
/** The body's first row: two pixels under the plates */
export const BODY_TOP = FOLDER_TAB.h + 2
/** The body: where the items go */
export const FOLDER_TRAY = { x: 0, y: BODY_TOP, w: FOLDER_W, h: FOLDER_H - BODY_TOP } as const

type Rect = [x: number, y: number, w: number, h: number, fill: string]
const LAST_X = FOLDER_W - 1
const LAST_Y = FOLDER_H - 1

/** The folder's pixels: the name's plate and the body, its corners cut in two steps; each folder has its own grain (its id is the seed) */
export function folderPixels(seed: string): Rect[] {
  const next = seededRandom(`${seed}:folder`)
  const rects: Rect[] = [...woodPlate(FOLDER_TAB.w, FOLDER_TAB.h)]
  // the floor, in streaks of grain along each row
  for (let y = BODY_TOP; y < FOLDER_H; y++) {
    const corner = y === BODY_TOP || y === LAST_Y ? 2 : y === BODY_TOP + 1 || y === LAST_Y - 1 ? 1 : 0
    const end = LAST_X - corner + 1
    for (let x = corner; x < end; ) {
      const colour = next() < 0.16 ? FOLDER.trayGrain : FOLDER.tray
      const length = Math.min(end - x, colour === FOLDER.tray ? scaled(5 + next() * 12) : scaled(2 + next() * 6))
      rects.push([x, y, length, 1, colour])
      x += length
    }
  }
  return rects
}

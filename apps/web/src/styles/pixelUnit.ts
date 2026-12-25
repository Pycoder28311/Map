// The pixel-art unit: how big one drawn pixel is on screen, for all of the app's pixel art: the cards (features/dashboard/cards), the page's
// background (features/dashboard/textures.ts), the buttons' and the Modal's metal frames (components/ui/pixel/frames.ts), the sidebar's rows and the
// text fields (styles/fields.css), the paper sheets… In CSS it is --pixel-unit. What is drawn keeps its size on screen whatever it is: the
// drawings are worked out from it. Not in it: the navbar's logo and its faint desk (too small for it).

// ── The number to change ─────────────────────────────────────────────────────────────────────────────────────────────────────────
/** One drawn pixel (px). Tried: 2 to 4. 240 (a card's side) divided by it is best a whole number: 2, 2.5, 3, 3.75, 4 */
export const PIXEL = 2
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** How many whole drawn pixels come nearest to a size on screen (px), at least one */
export const units = (px: number) => Math.max(1, Math.round(px / PIXEL))

/** A length of the cards' drawings, which were first drawn in pixels of 3.75px and then of 3px, in today's pixels: as big on screen as it
 *  was in those of 3px */
export const scaled = (drawn: number) => Math.round((Math.max(1, Math.round(drawn * 1.25)) * 3) / PIXEL)

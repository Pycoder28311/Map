// The Dashboard cards' boxes: every card, of every look, as tall (CARD_H), so a row lines up (each look arranges its own content inside);
// an article's book is as tall but narrower, 4:5 (book.ts: BOOK_SIZE)
const CARD_BASE =
  'group/card relative flex shrink-0 snap-start flex-col overflow-hidden rounded-(--card-radius) text-start shadow-sm ring-1 ring-line'
const PADDED = 'gap-2 p-2'
/** The card size (px): a square, as tall as a book's open ⋯ menu needs to go from its top to its bottom. A whole number of the app's pixels
 *  (styles/pixelUnit.ts). The class is the same number (Tailwind needs it written out), as is the height of book.ts's BOOK_SIZE */
export const CARD_W = 276
export const CARD_H = 276
export const CARD_SIZE = 'size-[276px]'
export const CARD = `${CARD_BASE} ${PADDED} ${CARD_SIZE}`
/** A card of a given size (for the empty state and the placeholders of a row) */
export const cardOf = (size: string, padded = true) => `${CARD_BASE} ${padded ? PADDED : ''} ${size}`

/** What sits on a card (its ⋯ menu): shown on hover or keyboard focus, and while its menu is open */
export const ON_HOVER = 'opacity-0 transition-opacity group-hover/card:opacity-100 group-focus-within/card:opacity-100 has-[:popover-open]:opacity-100'

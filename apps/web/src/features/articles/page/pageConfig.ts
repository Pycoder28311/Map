// The article page's sizes and timings, in one place.

/** How long the left column takes to slide open or closed (ms): the duration in COLUMN_MOVE) */
export const SIDE_SLIDE_MS = 350
/** The left column's place, and the same room on the article's right, open and close together, so the article moves in one smooth line */
export const COLUMN_MOVE = 'transition-[width,margin] duration-[350ms] ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none'

/** Below this page width (px) the left column (Contents, Messages, Notes) is not beside the article: its round buttons open it over the text */
export const SIDE_MIN_WIDTH = 1088

/** The room between the text and the Info box it flows around (px: the box's ms-4) */
export const INFO_GAP = 16

/** The banner's height (`--banner-h`, which the round buttons follow) */
export const BANNER_HEIGHT = '11rem'

/** A title's most characters */
export const TITLE_MAX = 200

/** A message opened by the pointer resting on its words closes this long after the pointer left them and its panel (ms) */
export const MESSAGE_HOVER_CLOSE_MS = 250

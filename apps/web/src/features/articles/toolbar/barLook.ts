// The look of the article's bars: the text bar (ArticleToolbar) and the links row under it (links/LinkRow).

/** The toolbar's lines in the dark theme: neutral grays, as Word's (ArticleBody); a pressed button's faint gold */
const WARM =
  'dark:[--color-line:#3b3b3b] dark:[--color-line-strong:#484848] dark:[--line:#3b3b3b] dark:[--line-strong:#484848] dark:[--row-border-color:#484848] dark:[&_button[aria-label][aria-pressed=true]]:[--btn-bg:rgb(201_161_74/0.16)] dark:[&_button[aria-label][aria-pressed=true]]:[--btn-hover-bg:rgb(201_161_74/0.22)]'

/** A bar: a faint black shade with a pixel missing at its corners (.pixel-box) and the padding in it; its buttons flat, lit while hovered or
 *  chosen (.article-bar, both in styles/buttons.css), every icon 1.25rem */
export const BAR_LOOK = `article-bar pixel-box border-2 border-transparent! p-base [--btn-icon-size:1.25rem] [&_button]:[--btn-icon-size:1.25rem] ${WARM}`

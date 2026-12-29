import type { ExplorableName } from '@map/shared'

/** The kinds Explore shows, in its order: a row each on /explore, a page each at /explore/<type> */
export const KINDS: { type: ExplorableName; label: string }[] = [
  { type: 'articles', label: 'Articles' },
  { type: 'maps', label: 'Maps' },
  { type: 'projects', label: 'Projects' },
]

/** Every button of Explore: text only, a plain rectangle behind it while hovered (styles/buttons.css: simple hover) */
export const SIMPLE_HOVER = 'ui-quiet ui-roomy ui-hover-plain'

/** An address of Explore with the search kept */
export const withSearch = (path: string, q: string) => (q ? `${path}?q=${encodeURIComponent(q)}` : path)

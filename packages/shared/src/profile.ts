// The profile page's lists (docs/plans/42): the objects of its tabs (Saved, Liked, Public, Shared) as the Dashboard's cards show them, and
// the comments I wrote. Saved stays on this device (the panel keys, `article:5`): the server only gives the cards of a page of them.
import { z } from 'zod'
import type { Author } from './common'
import type { ExplorableName } from './data.config'
import { searchText } from './explore'

/** One object of a profile tab: what its card shows and who made it (the same fields as an Explore item) */
export type ProfileObject = {
  type: ExplorableName
  id: number
  title: string
  /** The first words of its text (articles and projects; '' for the others) */
  preview: string
  createdAt: string
  owner: Author
  /** The caller made it */
  mine: boolean
}

/** A comment I wrote, with the article it is on (a click opens it there) */
export type MyComment = {
  id: number
  articleId: number
  articleTitle: string
  /** Its first words (at most MY_COMMENT_EXCERPT characters) */
  excerpt: string
  createdAt: string
}

/** The longest excerpt of a comment in the Comments tab */
export const MY_COMMENT_EXCERPT = 160

/** GET /api/comments/mine?q=: my comments, newest first, a page at a time; `q` searches their text and the article's title */
export const myCommentsFilter = z.object({ q: searchText })

/** The panel type (the first part of a panel key, `article:5`) of each table a profile card can show */
export const PANEL_TYPE_OF = { projects: 'project', folders: 'folder', articles: 'article', maps: 'map' } as const satisfies Record<ExplorableName, string>
const TABLE_OF_PANEL = Object.fromEntries(Object.entries(PANEL_TYPE_OF).map(([table, panel]) => [panel, table])) as Record<string, ExplorableName>

/** The most objects one batch asks for */
export const OBJECTS_BATCH_MAX = 50

/** A panel key (`article:5`) as a table and an id; null when it names nothing a card can show */
export function parsePanelKey(key: string): { type: ExplorableName; id: number } | null {
  const [panel, id, ...rest] = key.split(':')
  const type = TABLE_OF_PANEL[panel]
  const n = Number(id)
  return type && rest.length === 0 && Number.isInteger(n) && n > 0 ? { type, id: n } : null
}

/** GET /api/objects/batch?keys=article:5,map:7: the cards of these objects (the readable ones), in the keys' order */
export const objectsBatchQuery = z.object({
  keys: z
    .string()
    .max(OBJECTS_BATCH_MAX * 24)
    .transform((text) => text.split(',').map((k) => k.trim()).filter(Boolean))
    .pipe(z.array(z.string()).max(OBJECTS_BATCH_MAX))
    .transform((keys) => [...new Set(keys)].map(parsePanelKey).filter((k): k is { type: ExplorableName; id: number } => k !== null)),
})
export type ObjectsBatchQuery = z.infer<typeof objectsBatchQuery>


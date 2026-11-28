// Explore (docs/plans/41): the public objects of everyone, for everyone signed in, newest first, a page at a time; a search and a type.
import { z } from 'zod'
import type { Author } from './common'
import { EXPLORABLE, type ExplorableName } from './data.config'

/** The longest search */
export const EXPLORE_QUERY_MAX = 100

/** A search of a list (`?q=`): trimmed, at most EXPLORE_QUERY_MAX characters; empty is none. `%` and `_` are matched as themselves */
export const searchText = z
  .string()
  .trim()
  .transform((q) => q.slice(0, EXPLORE_QUERY_MAX))
  .optional()
  .transform((q) => (q ? q : undefined))
  // (the key may be missing from the parsed object too)
  .optional()

/**
 * GET /api/explore?q=&type=&mine=: a search (its title, or an article's or project's first words), one table, and only the caller's own
 * (`mine=true`: the profile's Public tab, docs/plans/42); all optional
 */
export const exploreFilter = z.object({
  q: searchText,
  type: z.enum(EXPLORABLE).optional(),
  mine: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === 'true' ? true : undefined))
    .optional(),
})
export type ExploreFilter = z.infer<typeof exploreFilter>

/** One public object: what its card shows, and who made it */
export type ExploreItem = {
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

// The cards of a resource's Dashboard row, sorted by date. Pure (sortByDate.test.ts).
import { compareIds } from '../../lib/resource/order'

/** A row's sort (none: the server's order) */
export type CardSort = 'updated' | 'newest' | 'oldest'
export const SORT_LABEL: Record<CardSort, string> = { updated: 'Last updated', newest: 'Newest', oldest: 'Oldest' }
/** What a sort button picks: a sort, or the server's order, said outright (where the default is a sort) */
export type SortChoice = CardSort | 'manual'

type Item = { id: string; createdAt?: string; updatedAt?: string }

/** The cards sorted by the date they were made or last changed (a copy), or in the server's order without a sort. Ties: by id */
export function sortByDate<T extends Item>(items: T[], sort: SortChoice | null): T[] {
  if (!sort || sort === 'manual') return items
  const at = (item: Item) => {
    const date = sort === 'updated' ? (item.updatedAt ?? item.createdAt) : item.createdAt
    return date ? Date.parse(date) : 0
  }
  return [...items].sort((a, b) => (sort === 'oldest' ? at(a) - at(b) : at(b) - at(a)) || compareIds(a.id, b.id))
}

import type { FollowItem } from '@map/shared'

/** People shown a page in the profile's people section (docs/plans/42) */
export const PEOPLE_PAGE = 8

/** The people of a list whose names contain the search (case does not matter) */
export const matchPeople = (items: FollowItem[], q: string) => {
  const search = q.trim().toLowerCase()
  return search ? items.filter((f) => f.user.name.toLowerCase().includes(search)) : items
}

// An item's parent (docs/plans/51): one id column per parent type (`project` → `projectId`, `folder` → `folderId`), at most one of
// them set. The app still thinks of a parent as `{ type, id }`; these read it from an item and write it back as the columns
import { DATA } from '@map/shared'

/** Every parent type some table links to (the data config's `link.types`) */
export const PARENT_TYPES: readonly string[] = [
  ...new Set(Object.values(DATA).flatMap((t) => ('link' in t && t.link ? Object.keys(t.link.types) : []))),
]

export type ParentRef = { type: string; id: string }

/** The column of a parent type */
export const parentColumn = (type: string) => `${type}Id`

/** The parent an item is in; null when it has none */
export function parentOf(item: Record<string, unknown> | null | undefined): ParentRef | null {
  if (!item) return null
  for (const type of PARENT_TYPES) {
    const id = item[parentColumn(type)]
    if (typeof id === 'string' && id) return { type, id }
  }
  return null
}

/** The columns that put an item in this parent (every other parent column null); null: in none */
export function parentFields(parent: { type: string | null; id: string | null } | null | undefined): Record<string, string | null> {
  const out: Record<string, string | null> = {}
  for (const type of PARENT_TYPES) out[parentColumn(type)] = null
  if (parent?.type && parent.id && PARENT_TYPES.includes(parent.type)) out[parentColumn(parent.type)] = parent.id
  return out
}

/** The list filter of one parent's items */
export const parentFilter = (parent: ParentRef) => ({ [parentColumn(parent.type)]: parent.id })

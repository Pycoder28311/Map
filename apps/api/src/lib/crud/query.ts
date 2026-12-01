import { eq, isNull, type SQL } from 'drizzle-orm'
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core'
import type { AnyResource } from './define'
import { badRequest } from './errors'
import { decodeCursor, decodeKeysCursor, parseLimit, type OrderKey, type SortDirection } from './pagination'
import { fixedOrder, type ListSpec } from './table'

export type ListQuery = {
  limit: number
  cursor: ReturnType<typeof decodeCursor>
  list: ListSpec
  sortColumn: AnySQLiteColumn
  dir: SortDirection
  filters: SQL[]
  include: string[]
  /** A list with a fixed order (ListSpec `dir`): its keys, `id` last, and the cursor's values. null otherwise */
  order: { keys: (OrderKey & { key: string })[]; cursor: ReturnType<typeof decodeKeysCursor> } | null
}

const RESERVED = new Set(['limit', 'cursor', 'sort', 'include'])

/** A filter value from the address bar, converted to the column's type (anything else → 400) */
function filterValue(res: AnyResource, key: string, raw: string): SQL {
  const col = res.meta.allColumns[key]!
  if (raw === 'null') {
    if (col.notNull) throw badRequest(`${key} can't be null`)
    return isNull(col)
  }
  if (raw.length > 200) throw badRequest(`${key} is too long`)
  switch (col.columnType) {
    case 'SQLiteText':
      return eq(col, raw)
    case 'SQLiteBoolean':
      if (raw !== 'true' && raw !== 'false') throw badRequest(`${key} must be true or false`)
      return eq(col, raw === 'true')
    case 'SQLiteInteger':
    case 'SQLiteReal':
    case 'SQLiteNumeric': {
      if (!/^-?\d+(\.\d+)?$/.test(raw)) throw badRequest(`${key} must be a number`)
      return eq(col, Number(raw))
    }
    case 'SQLiteTimestamp': {
      if (!/^\d{1,15}$/.test(raw)) throw badRequest(`${key} must be a time in milliseconds`)
      return eq(col, new Date(Number(raw)))
    }
    default:
      throw badRequest(`${key} can't be used as a filter`)
  }
}

/**
 * Parses a list request. Only the table's declared lists are allowed: the filters given must be
 * exactly one list's filters and the sort its sort column — so every allowed query has an index.
 * Unknown parameters are refused (a typo must not silently return a different list).
 * `forced` filters come from the route (e.g. /projects/:id/notes), not from the user.
 */
export function parseListQuery(res: AnyResource, query: Record<string, string>, forced: Record<string, string> = {}): ListQuery {
  const filterKeys = new Set(res.meta.lists.flatMap((l) => l.filter ?? []))
  // the Trash (table option `trash`): every list filters by it, the rows NOT in the Trash unless asked
  const trashKey = res.meta.info.options.trash
  for (const key of Object.keys(query)) {
    if (!RESERVED.has(key) && !filterKeys.has(key) && key !== trashKey) throw badRequest(`Unknown parameter "${key}"`)
  }
  const trash = trashKey ? (forced[trashKey] ?? query[trashKey] ?? 'false') : undefined
  if (trash !== undefined && trash !== 'true' && trash !== 'false') throw badRequest(`${trashKey} must be true or false`)
  const given = {
    ...Object.fromEntries(Object.entries(query).filter(([k]) => filterKeys.has(k))),
    ...Object.fromEntries(Object.entries(forced).filter(([k]) => k !== trashKey)),
  }
  const givenKeys = Object.keys(given).sort().join(',')

  const sortRaw = query.sort ?? ''
  const dir: SortDirection = sortRaw.startsWith('-') || sortRaw === '' ? 'desc' : 'asc'
  const sortKey = sortRaw.replace(/^-/, '')

  const candidates = res.meta.lists.filter((l) => [...(l.filter ?? [])].sort().join(',') === givenKeys)
  // a fixed-order list (ListSpec `dir`) matches ?sort only in its own direction
  const list = sortKey ? candidates.find((l) => l.sort === sortKey && (!l.dir || l.dir === dir)) : candidates[0]
  if (!list) {
    const allowed = res.meta.lists
      .map((l) => `${(l.filter ?? []).map((f) => `${f}=…`).join('&') || '(no filter)'} sort=${l.dir === 'desc' ? '-' : ''}${l.sort}${l.then?.length ? ' (fixed order)' : ''}`)
      .join('; ')
    throw badRequest(`This list isn't available. Allowed: ${allowed}`)
  }

  const include = query.include ? [...new Set(query.include.split(','))] : []
  for (const name of include) {
    if (!(res.includable ?? []).includes(name)) throw badRequest(`"${name}" can't be included`)
  }

  const fixed = fixedOrder(list)
  const order = fixed
    ? {
        keys: fixed.map((k) => ({ key: k.key, column: k.key === 'id' ? res.meta.idColumn : res.meta.allColumns[k.key]!, dir: k.dir })),
        cursor: decodeKeysCursor(query.cursor, fixed.length),
      }
    : null
  return {
    limit: parseLimit(query.limit, res.meta.maxPageSize, res.meta.defaultPageSize),
    cursor: fixed ? null : decodeCursor(query.cursor),
    list,
    sortColumn: res.meta.allColumns[list.sort]!,
    dir: list.dir ?? dir,
    order,
    filters: [...(trashKey ? [filterValue(res, trashKey, trash!)] : []), ...Object.entries(given).map(([k, v]) => filterValue(res, k, v))],
    include,
  }
}

/** ?include= for a single row */
export function parseInclude(res: AnyResource, raw: string | undefined): string[] {
  const include = raw ? [...new Set(raw.split(','))] : []
  for (const name of include) {
    if (!(res.includable ?? []).includes(name)) throw badRequest(`"${name}" can't be included`)
  }
  return include
}

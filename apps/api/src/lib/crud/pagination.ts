import { site } from '@backendformat/shared'
import { asc, desc, sql, type SQL } from 'drizzle-orm'
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core'
import { badRequest } from './errors'

export const DEFAULT_PAGE_SIZE: number = site.crud.pageSize
export const MAX_PAGE_SIZE: number = site.crud.maxPageSize

export type Page<T> = { items: T[]; nextCursor: string | null }
export type SortDirection = 'asc' | 'desc'

type CursorValue = string | number
type Cursor = { v: CursorValue; id: string }

/** ?limit=: default 20, at most 100 */
export function parseLimit(raw: string | undefined, max = MAX_PAGE_SIZE, fallback = DEFAULT_PAGE_SIZE): number {
  if (raw === undefined || raw === '') return Math.min(fallback, max)
  if (!/^\d{1,4}$/.test(raw)) throw badRequest('limit must be a whole number')
  const n = Number(raw)
  if (n < 1 || n > max) throw badRequest(`limit must be between 1 and ${max}`)
  return n
}

/** The value a row has in the sort column, as stored in D1 (dates → milliseconds, booleans → 0/1) */
export function storedValue(value: unknown): CursorValue {
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'boolean') return value ? 1 : 0
  if (typeof value === 'number' || typeof value === 'string') return value
  throw new Error('Unsupported sort value')
}

export const encodeCursor = (v: CursorValue, id: string) =>
  btoa(JSON.stringify({ v, id })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** A cursor from ?cursor=. Anything malformed is a 400 — it's only a position, never trusted further */
export function decodeCursor(raw: string | undefined): Cursor | null {
  if (!raw) return null
  try {
    if (raw.length > 500) throw new Error()
    const json = JSON.parse(atob(raw.replace(/-/g, '+').replace(/_/g, '/'))) as unknown
    const c = json as Partial<Cursor>
    const okValue = typeof c.v === 'string' ? c.v.length <= 300 : typeof c.v === 'number' && Number.isFinite(c.v)
    if (!json || typeof json !== 'object' || !okValue || typeof c.id !== 'string' || c.id.length > 64) throw new Error()
    return { v: c.v as CursorValue, id: c.id }
  } catch {
    throw badRequest('Invalid cursor')
  }
}

/**
 * "After this position" for keyset pagination: (sort, id) strictly after the cursor in the chosen
 * direction. With the (… , sort, id) index, D1 jumps straight there instead of skipping rows.
 */
export function afterCursor(sortCol: AnySQLiteColumn, idCol: AnySQLiteColumn, dir: SortDirection, cursor: Cursor | null): SQL | undefined {
  if (!cursor) return undefined
  // A row-value comparison "(sort, id) < (?, ?)": SQLite seeks to that spot in the index. The same
  // condition written with OR ("sort < ? OR (sort = ? AND id < ?)") made it read every row before
  // the cursor, so page N cost N pages (measured: 31 rows for the 2nd page of 10)
  const value = sql.param(rawParam(sortCol, cursor.v), sortCol) // the STORED value, mapped like the column
  const id = sql.param(cursor.id, idCol)
  return dir === 'desc' ? sql`(${sortCol}, ${idCol}) < (${value}, ${id})` : sql`(${sortCol}, ${idCol}) > (${value}, ${id})`
}

/** Binds a stored value for a column without the column's JS → DB conversion */
function rawParam(col: AnySQLiteColumn, v: CursorValue) {
  const mode = (col as unknown as { mode?: string }).mode
  if (mode === 'timestamp_ms' && typeof v === 'number') return new Date(v)
  if (mode === 'timestamp' && typeof v === 'number') return new Date(v * 1000)
  if (mode === 'boolean' && typeof v === 'number') return v === 1
  return v
}

export const orderFor = (sortCol: AnySQLiteColumn, idCol: AnySQLiteColumn, dir: SortDirection) =>
  dir === 'desc' ? [desc(sortCol), desc(idCol)] : [asc(sortCol), asc(idCol)]

/** Builds a page from `limit + 1` rows: the extra row only says whether there is a next page */
export function toPage<T extends Record<string, unknown>>(rows: T[], limit: number, sortKey: string): Page<T> {
  const items = rows.slice(0, limit)
  const last = items[items.length - 1]
  return {
    items,
    nextCursor: rows.length > limit && last ? encodeCursor(storedValue(last[sortKey]), String(last.id)) : null,
  }
}

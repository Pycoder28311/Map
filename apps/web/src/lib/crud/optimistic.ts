// Opt-in instant updates ({ optimistic: true }): change or remove a row in the cached copies at
// once, keep a snapshot, and put it back exactly if the server refuses. The lists are refreshed
// after the answer either way, so the server always has the last word.
import type { QueryClient, QueryKey } from '@tanstack/react-query'

export type Snapshot = [QueryKey, unknown][]

type Row = { id: string } & Record<string, unknown>
type Infinite = { pages: { items: Row[]; nextCursor: string | null }[]; pageParams: unknown[] }

const isInfinite = (d: unknown): d is Infinite =>
  !!d && typeof d === 'object' && Array.isArray((d as Infinite).pages) && (d as Infinite).pages.every((p) => Array.isArray(p?.items))
const isRow = (d: unknown): d is Row => !!d && typeof d === 'object' && typeof (d as Row).id === 'string'

/** Only fields the cached row already has are changed (e.g. `tagIds` is input, not a row field) */
function applyPatch(row: Row, patch: Record<string, unknown>): Row {
  const next = { ...row }
  for (const [k, v] of Object.entries(patch)) if (k in row && v !== undefined) next[k] = v
  return next
}

function mapRows(data: unknown, fn: (row: Row) => Row | null): unknown {
  if (isInfinite(data)) {
    return { ...data, pages: data.pages.map((p) => ({ ...p, items: p.items.map(fn).filter((r): r is Row => r !== null) })) }
  }
  if (isRow(data)) return fn(data) ?? data
  return data
}

export const snapshot = (qc: QueryClient, key: QueryKey): Snapshot => qc.getQueriesData({ queryKey: key })

export function restore(qc: QueryClient, snap: Snapshot | undefined) {
  for (const [key, data] of snap ?? []) qc.setQueryData(key, data)
}

/** Changes row `id` in every cached list and copy under `key`; returns what to restore */
export function patchRow(qc: QueryClient, key: QueryKey, id: string, patch: Record<string, unknown>): Snapshot {
  const snap = snapshot(qc, key)
  for (const [k, data] of snap) qc.setQueryData(k, mapRows(data, (r) => (r.id === id ? applyPatch(r, patch) : r)))
  return snap
}

/** Takes row `id` out of every cached list under `key`; returns what to restore */
export function removeRow(qc: QueryClient, key: QueryKey, id: string): Snapshot {
  const snap = snapshot(qc, key)
  for (const [k, data] of snap) if (isInfinite(data)) qc.setQueryData(k, mapRows(data, (r) => (r.id === id ? null : r)))
  return snap
}

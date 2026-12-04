// The order a list comes in from the server, as a comparison, so a written item can be put where the server would list it.
// The same rule as the server's fixed order (apps/api/src/lib/crud/table.ts fixedOrder; pure, order.test.ts): pinned first, then
// position, then id compared as text like SQLite does (ascending when there is a position, descending when there is not).
import { comparePositions } from '@map/shared'
import type { ListOrder } from './types'

type Row = { id: string; pinned?: unknown; position?: unknown }

/** Two ids by code units (the server's text order of its UUIDs) */
export const compareIds = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** < 0 when `a` is listed before `b` */
export function compareFor(order: ListOrder): (a: Row, b: Row) => number {
  return (a, b) => {
    if (order.pinned) {
      const byPinned = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
      if (byPinned !== 0) return byPinned
    }
    if (order.position) {
      // Keys (shared/position.ts), compared by code units like the server's index
      const byPosition = comparePositions(String(a.position ?? ''), String(b.position ?? ''))
      if (byPosition !== 0) return byPosition
    }
    const byId = compareIds(a.id, b.id)
    return order.position ? byId : -byId
  }
}

// Sharing (access 'shared', docs/crud.md): who may open or change ONE row, decided in the database.
// The row and the caller's right on it are read in ONE query (the primary key + the unique index of the
// rights table). Lists, create and remove stay the owner's (lib/crud/access.ts).
import { and, eq, exists, or, sql, type SQL } from 'drizzle-orm'
import type { AnyResource, CrudCtx, RowAccess } from './define'
import { hidden, selection, type Extras } from './relations'
import { columnsOf } from './table'

type Row = Record<string, unknown>

const rightsCols = (res: AnyResource) => columnsOf(res.meta.shared!.rights)

/**
 * What the caller may do with a row, from its owner, its Trash flag, the caller's role and its
 * visibility: the owner always; nobody else while it is in the Trash; else the role a right gives,
 * or reader when it is public. null = nothing (the row then answers exactly like a missing one: 404).
 */
export function accessFrom(row: Row, userId: string): RowAccess | null {
  if (row.__owner === userId) return 'owner'
  if (row.__trash === true || row.__trash === 1) return null
  if (row.__role === 'editor' || row.__role === 'reader') return row.__role
  return row.__visibility === 'public' ? 'reader' : null
}

/**
 * One row of a shared resource and what the caller may do with it, in one query. `extras`: more hidden
 * columns the caller needs (includes, the update's change check). null: no such row, or nothing allowed.
 */
export async function readWithAccess(res: AnyResource, ctx: CrudCtx, id: string, extras: Extras = {}): Promise<{ row: Row; access: RowAccess } | null> {
  const me = ctx.user?.id
  if (!me) return null
  const shared = res.meta.shared!
  const rc = rightsCols(res)
  const trashKey = res.meta.info.options.trash
  const sel = {
    ...selection(res, extras),
    __owner: hidden(res.meta.ownerColumn!, '__owner'),
    __role: hidden(rc.role!, '__role'),
    ...(shared.visibility ? { __visibility: hidden(shared.visibility, '__visibility') } : {}),
    ...(trashKey ? { __trash: hidden(res.meta.allColumns[trashKey]!, '__trash') } : {}),
  }
  const row = (
    (await ctx.db
      .select(sel)
      .from(res.table)
      .leftJoin(shared.rights, and(eq(rc.resource!, res.name), eq(rc.rowId!, res.meta.idColumn), eq(rc.userId!, me)))
      .where(eq(res.meta.idColumn, id))
      .limit(1)) as Row[]
  )[0]
  if (!row) return null
  const access = accessFrom(row, me)
  return access ? { row, access } : null
}

/**
 * The rows the caller may CHANGE, as a WHERE condition inside the UPDATE itself: their own, or one
 * shared with them as editor that is not in the Trash. Checked again by the database at write time,
 * so a right removed a moment before the write is respected.
 */
export function editableRows(res: AnyResource, ctx: CrudCtx): SQL {
  const me = ctx.user!.id
  const rc = rightsCols(res)
  const trashKey = res.meta.info.options.trash
  const editor = exists(
    ctx.db
      .select({ one: sql`1` })
      .from(res.meta.shared!.rights)
      .where(and(eq(rc.resource!, res.name), eq(rc.rowId!, res.meta.idColumn), eq(rc.userId!, me), eq(rc.role!, 'editor'))),
  )
  return or(eq(res.meta.ownerColumn!, me), and(trashKey ? eq(res.meta.allColumns[trashKey]!, false) : undefined, editor))!
}

/** "The caller owns row `id`", as a condition for statements on other tables (run before the row's delete) */
export function ownedRow(res: AnyResource, ctx: CrudCtx, id: string): SQL {
  return exists(
    ctx.db
      .select({ one: sql`1` })
      .from(res.table)
      .where(and(eq(res.meta.idColumn, id), eq(res.meta.ownerColumn!, ctx.user!.id))),
  )
}

/** Deletes the rights of a row, only while the caller owns it (run in the same batch, before the row's delete) */
export function removeRights(res: AnyResource, ctx: CrudCtx, id: string) {
  const rc = rightsCols(res)
  return ctx.db.delete(res.meta.shared!.rights).where(and(eq(rc.resource!, res.name), eq(rc.rowId!, id), ownedRow(res, ctx, id)))
}

/**
 * For routes of a site's own (e.g. a file that belongs to a shared row): the caller's access to one
 * row, or null (answer 404). canEdit: owner or editor.
 */
export async function accessOf(res: AnyResource, ctx: CrudCtx, id: string): Promise<RowAccess | null> {
  return (await readWithAccess(res, ctx, id))?.access ?? null
}
export const canEdit = (access: RowAccess | null) => access === 'owner' || access === 'editor'

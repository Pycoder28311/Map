// What the object resources share (projects, notes, folders, articles, maps; docs/plans/49): who may write which field, the preview,
// where a new row goes, and what goes with a deleted row. Each resource file is one defineResource() that uses these.
import { positionBefore, previewOf } from '@map/shared'
import { and, asc, eq, sql, type SQL } from 'drizzle-orm'
import { articles, folders, invitations, maps, notes, projects } from '../db/schema'
import type { CrudCtx } from '../lib/crud'
import { columnsOf } from '../lib/crud/table'
import { HttpError } from '../lib/errors'

type Input = Record<string, unknown>

/**
 * A shared row's fields that are its owner's only (docs/plans/34, 40): their sidebar (pin, place, project or folder), their Trash, who
 * may see it, and what a note is about. An editor sending one: 403; people other than the owner don't get them
 */
const OWNER_FIELDS = ['pinned', 'position', 'archived', 'visibility', 'projectId', 'folderId', 'attachedMapId', 'attachedArticleId', 'attachedNode']
export const ownerFieldsOf = (table: Parameters<typeof columnsOf>[0]) => {
  const cols = columnsOf(table)
  return OWNER_FIELDS.filter((k) => k in cols)
}

/** The preview of a row's text (lists send it instead of the text): written with the text, in the same write */
export const withPreview = <T extends Input>(input: T): T =>
  typeof input.content === 'string' ? ({ ...input, preview: previewOf(input.content) } as T) : input

/** The tables whose rows are ordered by (pinned, position): a project's page mixes them, so their keys compare with each other */
const ORDERED_TABLES = [projects, notes, folders, articles, maps] as const

/**
 * The position of a new row that has none: before every row of the user that has the same pinned flag and Trash flag, in every
 * ordered table, so it comes first wherever it is shown. One batch of five reads, each the first row of a list index. No other row
 * moves
 */
async function firstPosition(ctx: CrudCtx, pinned: boolean, archived: boolean): Promise<string> {
  const me = ctx.user!.id
  const reads = ORDERED_TABLES.map((t) =>
    ctx.db
      .select({ position: t.position })
      .from(t)
      .where(and(eq(t.userId, me), eq(t.archived, archived), eq(t.pinned, pinned)))
      .orderBy(asc(t.position))
      .limit(1),
  )
  const results = (await ctx.db.batch(reads as never)) as { position: string }[][]
  const smallest = results
    .map((rows) => rows[0]?.position)
    .reduce<string | undefined>((min, key) => (key !== undefined && (min === undefined || key < min) ? key : min), undefined)
  return positionBefore(smallest)
}

/** A new row: its preview, and its place (first) when the client sent none */
export async function placeNew<T extends Input>(ctx: CrudCtx, input: T): Promise<T> {
  const placed = input.position === undefined ? { ...input, position: await firstPosition(ctx, input.pinned === true, input.archived === true) } : input
  return withPreview(placed)
}

/**
 * Moving a row: setting one parent clears the other (the app sends only the new one; the table's CHECK allows one at most).
 * Only the owner gets here with a parent (both are owner fields)
 */
export function oneParentAtATime<T extends Input>(input: T): T {
  if (input.projectId && input.folderId === undefined) return { ...input, folderId: null }
  if (input.folderId && input.projectId === undefined) return { ...input, projectId: null }
  return input
}

/** How many folder levels up a cycle is looked for */
const MAX_DEPTH = 20

/**
 * A folder can't go into itself or one of its own subfolders: one recursive read up from the new parent through the owner's
 * folders (the primary key at each level)
 */
export async function checkFolderCycle(ctx: CrudCtx, selfId: string, parentId: unknown) {
  if (typeof parentId !== 'string') return
  const bad = (message: string) => new HttpError(400, 'VALIDATION_FAILED', message, [{ path: 'folderId', message }])
  if (parentId === selfId) throw bad('A folder cannot be inside itself')
  const me = ctx.user!.id
  const found = await ctx.db.all(sql`
    WITH RECURSIVE up(id, parent, depth) AS (
      SELECT id, folder_id, 0 FROM folders WHERE id = ${parentId} AND user_id = ${me}
      UNION ALL
      SELECT f.id, f.folder_id, up.depth + 1 FROM folders f JOIN up ON f.id = up.parent
      WHERE f.user_id = ${me} AND up.depth < ${MAX_DEPTH}
    )
    SELECT 1 FROM up WHERE id = ${selfId} LIMIT 1`)
  if (found.length > 0) throw bad('A folder cannot be inside its own subfolders')
}

/**
 * A shared row's JSON: what the caller may do (`access`, added by the CRUD system), whether they saved the last version
 * (`editedByMe`: a draft kept after a save that landed but was never answered is theirs). Who saved stays private
 */
export const sharedJson = <R extends { editedBy?: string | null }>({ editedBy, ...row }: R, ctx: CrudCtx) => ({
  ...row,
  editedByMe: editedBy != null && editedBy === ctx.user?.id,
})

/**
 * The rows deleted with a shared row, in the same batch (its rights are deleted by the CRUD system): the invitations to it. Only
 * the owner sends them (resources/invitations), so the sender's index finds them
 */
export const invitationsOf =
  (resource: string) =>
  (ctx: CrudCtx, id: string, owned: SQL) => [
    ctx.db
      .delete(invitations)
      .where(and(eq(invitations.senderId, ctx.user!.id), eq(invitations.objectType, resource), eq(invitations.objectId, id), owned)),
  ]

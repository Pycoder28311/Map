// Who else may read or edit a shared row (docs/plans/34, 40, 50): BackendFormat's rights table (object_right: `resource` = the table's
// name, `row_id`), written by the site's own routes as docs/crud.md says (who may give a right is a product rule). People join only by
// an accepted invitation (routes/invitations.ts); here:
//
//   GET    /api/object-rights?objectType=&objectId=  the row's creator, then its collaborators (the creator and the collaborators ask)
//   PATCH  /api/object-rights/:id { role }           the creator changes someone's role
//   DELETE /api/object-rights/:id                    the creator takes a right away, or the collaborator leaves
//   POST   /api/object-rights/apply                  the privacy panel's Apply: the visibility and the people taken out, in one batch
//   GET    /api/object-rights/editor-counts          how many editors each of the caller's own articles has (the Dashboard's cards)
//
// Anyone else gets 404, the same as for a row that does not exist.
import { ROLES, rowId, type Role, type ShareableName, type Visibility } from '@map/shared'
import { rightsApply, rightsFilter, type Collaborator, type Right, type Sharing } from '@map/shared'
import { and, asc, count, eq, inArray } from 'drizzle-orm'
import { Hono } from 'hono'
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core'
import { z } from 'zod'
import { articles, objectRight, user } from '../db/schema'
import type { AnyResource, CrudCtx } from '../lib/crud/define'
import { notFound } from '../lib/errors'
import { validate } from '../lib/validate'
import { requireAuth, type AuthedEnv } from '../middleware/auth'
import { ctxOf, SHARED } from './social'

const idParam = z.object({ id: rowId })
const roleUpdate = z.object({ role: z.enum(ROLES) }).strict()

/** A shared table's columns (each has id, userId, archived, visibility) */
const colsOf = (res: AnyResource) => res.meta.allColumns as Record<'id' | 'userId' | 'archived' | 'visibility', AnySQLiteColumn>

/** The caller's own row of this table (its visibility), or 404: only the owner sees and changes who may see a row (one read) */
async function ownRow(ctx: CrudCtx, name: ShareableName, id: string): Promise<{ visibility: Visibility }> {
  const res = SHARED[name]
  const c = colsOf(res)
  const [row] = (await ctx.db
    .select({ visibility: c.visibility })
    .from(res.table)
    .where(and(eq(c.id, id), eq(c.userId, ctx.user!.id)))
    .limit(1)) as { visibility: Visibility }[]
  if (!row) throw notFound()
  return row
}

/** The people of a row with their names and pictures, in the order they were given their right */
async function rightsOf(ctx: CrudCtx, name: ShareableName, id: string): Promise<Right[]> {
  const rows = await ctx.db
    .select({ id: objectRight.id, role: objectRight.role, userId: user.id, name: user.name, image: user.image })
    .from(objectRight)
    .innerJoin(user, eq(user.id, objectRight.userId))
    .where(and(eq(objectRight.resource, name), eq(objectRight.rowId, id)))
    .orderBy(asc(objectRight.createdAt), asc(objectRight.id))
  return rows.map((r) => ({ id: r.id, role: r.role as Role, user: { id: r.userId, name: r.name, image: r.image } }))
}

/** One right, its person, and the row it is on (the routes say who may see or change it) */
async function rightRow(ctx: CrudCtx, id: string) {
  const [row] = await ctx.db
    .select({ id: objectRight.id, role: objectRight.role, resource: objectRight.resource, rowId: objectRight.rowId, userId: user.id, name: user.name, image: user.image })
    .from(objectRight)
    .innerJoin(user, eq(user.id, objectRight.userId))
    .where(eq(objectRight.id, id))
    .limit(1)
  if (!row || !(row.resource in SHARED)) return null
  const right: Right = { id: row.id, role: row.role as Role, user: { id: row.userId, name: row.name, image: row.image } }
  return { right, resource: row.resource as ShareableName, rowId: row.rowId }
}

/** One right, for its row's owner: null when there is none or it is not theirs */
async function ownersRight(ctx: CrudCtx, id: string): Promise<Right | null> {
  const found = await rightRow(ctx, id)
  if (!found) return null
  const owns = await ownRow(ctx, found.resource, found.rowId).then(
    () => true,
    () => false,
  )
  return owns ? found.right : null
}

/**
 * The people of a shared row as its creator and its collaborators see them: the creator first, then the others in the order they
 * joined. Two reads (the row with its owner; its rights). Anyone else, a reader of a public row too, gets 404
 */
async function collaboratorsOf(ctx: CrudCtx, name: ShareableName, id: string): Promise<Collaborator[]> {
  const me = ctx.user!.id
  const res = SHARED[name]
  const c = colsOf(res)
  const [row] = (await ctx.db
    .select({ ownerId: user.id, name: user.name, image: user.image, archived: c.archived })
    .from(res.table)
    .innerJoin(user, eq(user.id, c.userId))
    .where(eq(c.id, id))
    .limit(1)) as { ownerId: string; name: string; image: string | null; archived: boolean }[]
  if (!row) throw notFound()
  const rights = await rightsOf(ctx, name, id)
  const mine = row.ownerId === me
  if (!mine && (row.archived || !rights.some((r) => r.user.id === me))) throw notFound()
  return [{ id: null, role: 'owner', user: { id: row.ownerId, name: row.name, image: row.image } }, ...rights]
}

/**
 * The privacy panel's Apply: the visibility (when it changed) and the people taken out, in one batch (all or nothing). Reads the row
 * once before (its owner, its visibility) and its people once after: the panel shows the answer
 */
async function applyRights(ctx: CrudCtx, input: z.infer<typeof rightsApply>): Promise<Sharing> {
  const { objectType: name, objectId: id } = input
  const before = await ownRow(ctx, name, id)
  const res = SHARED[name]
  const c = colsOf(res)
  const visibility = input.visibility ?? before.visibility
  const statements = [
    ...(input.remove.length > 0
      ? [ctx.db.delete(objectRight).where(and(eq(objectRight.resource, name), eq(objectRight.rowId, id), inArray(objectRight.userId, input.remove)))]
      : []),
    // Not a change of the row's own fields: its version stays. Only while it is still the caller's
    ...(visibility !== before.visibility
      ? [ctx.db.update(res.table).set({ visibility } as never).where(and(eq(c.id, id), eq(c.userId, ctx.user!.id)))]
      : []),
  ]
  if (statements.length > 0) await ctx.db.batch(statements as [never, ...never[]])
  return { visibility, rights: await rightsOf(ctx, name, id) }
}

/**
 * How many people besides the caller may edit each of the caller's own articles (not the trashed ones): only the articles that have
 * some. One read, from the owner's articles to their rights
 */
async function editorCounts(ctx: CrudCtx): Promise<{ id: string; editors: number }[]> {
  return ctx.db
    .select({ id: articles.id, editors: count() })
    .from(articles)
    .innerJoin(objectRight, and(eq(objectRight.resource, 'articles'), eq(objectRight.rowId, articles.id), eq(objectRight.role, 'editor')))
    .where(and(eq(articles.userId, ctx.user!.id), eq(articles.archived, false)))
    .groupBy(articles.id)
}

export const rightsRoutes = new Hono<AuthedEnv>()
  .use(requireAuth)
  .get('/editor-counts', async (c) => c.json({ items: await editorCounts(ctxOf(c)), nextCursor: null }, 200, { 'Cache-Control': 'private, no-store' }))
  .post('/apply', validate('json', rightsApply), async (c) => c.json(await applyRights(ctxOf(c), c.req.valid('json'))))
  .get('/', validate('query', rightsFilter), async (c) => {
    const { objectType, objectId } = c.req.valid('query')
    return c.json({ items: await collaboratorsOf(ctxOf(c), objectType, objectId), nextCursor: null }, 200, { 'Cache-Control': 'private, no-store' })
  })
  .patch('/:id', validate('param', idParam), validate('json', roleUpdate), async (c) => {
    const ctx = ctxOf(c)
    const { id } = c.req.valid('param')
    if (!(await ownersRight(ctx, id))) throw notFound()
    await ctx.db.update(objectRight).set({ role: c.req.valid('json').role }).where(eq(objectRight.id, id))
    const right = await ownersRight(ctx, id)
    if (!right) throw notFound()
    return c.json(right)
  })
  .delete('/:id', validate('param', idParam), async (c) => {
    const ctx = ctxOf(c)
    const { id } = c.req.valid('param')
    const found = await rightRow(ctx, id)
    if (!found) throw notFound()
    // A collaborator leaving; else only the row's owner takes a right away
    if (found.right.user.id !== ctx.user!.id) await ownRow(ctx, found.resource, found.rowId)
    await ctx.db.delete(objectRight).where(eq(objectRight.id, id))
    return c.body(null, 204)
  })

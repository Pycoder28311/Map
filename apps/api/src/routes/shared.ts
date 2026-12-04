// GET /api/shared?limit=&cursor=&objectType= (docs/plans/34, 40, 50): "Shared with me", the rows other people gave the caller a right
// on, newest first, a page at a time. One query: the caller's rights through object_right (user_id, created_at, id), each joined with
// its row (its title, whether it is in its owner's Trash) and the owner's name. Rows in the Trash, or gone, are left out.
// `objectType`: one table's rows only (the articles I am on, docs/plans/40)
import { SHAREABLE, sharedFilter, type Role, type ShareableName } from '@map/shared'
import type { SharedItem } from '@map/shared/v2'
import { and, eq, getTableColumns, sql, type SQL } from 'drizzle-orm'
import { alias, type AnySQLiteColumn, type SQLiteTable } from 'drizzle-orm/sqlite-core'
import { Hono } from 'hono'
import { objectRight, user } from '../db/schema'
import { validate } from '../lib/validate'
import { requireAuth, type AuthedEnv } from '../middleware/auth'
import { ctxOf, keyset, pageOf, pageParams, SHARED } from './social'

/** Each shareable table under its own name in the query, joined on the rights that point at it */
const joined = SHAREABLE.map((name) => {
  const table = alias(SHARED[name].table as SQLiteTable, `shared_${name}`)
  return { name, table, cols: getTableColumns(table) as Record<string, AnySQLiteColumn> }
})
/** The first value of a column of the joined rows (only one of them matches a right) */
const firstOf = (key: 'title' | 'archived' | 'userId') =>
  sql`coalesce(${sql.join(
    joined.map((j) => sql`${j.cols[key]!}`),
    sql`, `,
  )})`

export const sharedRoutes = new Hono<AuthedEnv>().get('/', requireAuth, validate('query', pageParams.extend(sharedFilter.shape)), async (c) => {
  const query = c.req.valid('query')
  const ctx = ctxOf(c)
  const page = keyset(objectRight.createdAt, objectRight.id, 'desc', query)
  const base = ctx.db
    .select({
      id: objectRight.id,
      createdAt: objectRight.createdAt,
      objectType: objectRight.resource,
      objectId: objectRight.rowId,
      role: objectRight.role,
      title: firstOf('title') as SQL<string | null>,
      owner: sql<string | null>`${user.name}`,
    })
    .from(objectRight)
    .$dynamic()
  const withRows = joined.reduce(
    (q, { name, table, cols }) => q.leftJoin(table, and(eq(objectRight.resource, name), eq(cols.id!, objectRight.rowId))),
    base,
  )
  const rows = await withRows
    .leftJoin(user, eq(user.id, firstOf('userId')))
    .where(
      and(
        eq(objectRight.userId, ctx.user!.id),
        query.objectType ? eq(objectRight.resource, query.objectType) : undefined,
        eq(firstOf('archived'), 0),
        page.after,
      ),
    )
    .orderBy(...page.order)
    .limit(page.limit)
  return c.json(
    pageOf(
      rows,
      query.limit,
      (r) => r,
      (r): SharedItem => ({
        id: r.id,
        objectType: r.objectType as ShareableName,
        objectId: r.objectId,
        title: r.title ?? '',
        role: r.role as Role,
        owner: r.owner === null ? null : { name: r.owner },
      }),
    ),
    200,
    { 'Cache-Control': 'private, no-store' },
  )
})

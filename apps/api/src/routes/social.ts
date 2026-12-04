// What Map's own routes share (docs/plans/50): the CRUD context of a request, the per-person rate limits, keyset pages over
// (created_at, id), the shared tables by name, and "what may the caller do with this article" inside another table's query.
// Each route file (rights, shared, users, follows, invitations, messages, comments, explore) builds on these and on lib/crud.
import { SHAREABLE, pageQuery, type Author, type ItemAccess, type ShareableName } from '@map/shared'
import { and, eq, type SQL } from 'drizzle-orm'
import type { Context } from 'hono'
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core'
import { getDb } from '../db'
import { articles, objectRight, user } from '../db/schema'
import type { AnyResource, CrudCtx, CrudDb } from '../lib/crud/define'
import { afterCursor, decodeCursor, encodeCursor, orderFor, type Page, type SortDirection } from '../lib/crud/pagination'
import { hidden } from '../lib/crud/relations'
import { accessFrom } from '../lib/crud/share'
import { HttpError } from '../lib/errors'
import type { AuthedEnv } from '../middleware/auth'
import { articles as articlesResource } from '../resources/articles'
import { folders } from '../resources/folders'
import { maps } from '../resources/maps'
import { notes } from '../resources/notes'
import { projects } from '../resources/projects'

/** The CRUD system's context for a signed-in request (what lib/crud's building blocks take) */
export function ctxOf(c: Context<AuthedEnv>): CrudCtx {
  return {
    db: getDb(c.env) as unknown as CrudDb,
    env: c.env,
    user: { id: c.var.user.id },
    waitUntil: (p) => c.executionCtx.waitUntil(p.catch((e: unknown) => console.error(e))),
  }
}

/** The signed-in person as an author (from the session: no read) */
export const meAsAuthor = (c: Context<AuthedEnv>): Author => ({ id: c.var.user.id, name: c.var.user.name, image: c.var.user.image ?? null })

/** An author from a joined user row; null once their account is deleted */
export const authorOf = (id: string | null, name: string | null, image: string | null): Author | null =>
  id && name != null ? { id, name, image } : null

/** A per-person limit of a Workers rate-limit binding (no database read): 429 past it */
export async function limitPerPerson(binding: RateLimit, userId: string, message: string) {
  const { success } = await binding.limit({ key: userId })
  if (!success) throw new HttpError(429, 'TOO_MANY_REQUESTS', message)
}

/** The shared resources by table name (object_right.resource is the table's name) */
export const SHARED: Record<ShareableName, AnyResource> = {
  projects,
  notes,
  folders,
  articles: articlesResource,
  maps,
} satisfies Record<(typeof SHAREABLE)[number], AnyResource>

// ── Pages over (created_at, id) ───────────────────────────────────────────────────────────────────────────────────────────────────

/** ?limit=&cursor= of Map's own lists */
export const pageParams = pageQuery

/** One page of a list ordered by (created_at, id) in `dir`: the WHERE part after the cursor, the ORDER BY, and the LIMIT (one more) */
export function keyset(createdAt: AnySQLiteColumn, id: AnySQLiteColumn, dir: SortDirection, page: { limit: number; cursor?: string }) {
  return { after: afterCursor(createdAt, id, dir, decodeCursor(page.cursor)) as SQL | undefined, order: orderFor(createdAt, id, dir), limit: page.limit + 1 }
}

/** The page of `limit + 1` rows: the extra one says there is a next page, whose cursor is the last row's (created_at, id) */
export function pageOf<R, T>(rows: R[], limit: number, keyOf: (row: R) => { createdAt: Date; id: string }, toItem: (row: R) => T): Page<T> {
  const kept = rows.slice(0, limit)
  const last = kept[kept.length - 1]
  const key = last ? keyOf(last) : null
  return { items: kept.map(toItem), nextCursor: rows.length > limit && key ? encodeCursor(key.createdAt.getTime(), key.id) : null }
}

// ── An article's access inside another table's query (messages, replies, comments) ──────────────────────────────────────────────

/** The hidden columns lib/crud/share.ts's accessFrom() reads, for the article joined in a query */
export const articleAccessColumns = {
  __owner: hidden(articles.userId, '__owner'),
  __trash: hidden(articles.archived, '__trash'),
  __visibility: hidden(articles.visibility, '__visibility'),
  __role: hidden(objectRight.role, '__role'),
}

/** The join of the caller's right on the article (object_right's unique index) */
export const articleRightJoin = (me: string) =>
  and(eq(objectRight.resource, 'articles'), eq(objectRight.rowId, articles.id), eq(objectRight.userId, me))

/** What the caller may do with the joined article; null: nothing (the row answers like a missing one) */
export const articleAccess = (row: Record<string, unknown>, me: string) => accessFrom(row, me) as ItemAccess | null

/** Whether an access may change the article's own content (and write its messages) */
export const editsArticle = (access: ItemAccess | null) => access === 'owner' || access === 'editor'

/** A person's public part, for selects */
export const personColumns = { name: user.name, image: user.image }

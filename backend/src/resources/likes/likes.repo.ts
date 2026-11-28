import { LIKABLE, type Like, type LikeInput, type LikeQuery, type LikeState, type Page, type ProfileObject } from '@map/shared'
import { and, eq, sql } from 'drizzle-orm'
import { likes } from '../../db/schema'
import { accessOf } from '../../lib/access'
import { userId, type Ctx } from '../../lib/crud'
import { notFound } from '../../lib/errors'
import { decodeCursor, encodeCursor, type PageParams } from '../../lib/pagination'
import { contains } from '../../lib/search'
import { socialLimit } from '../follows/follows.repo'
import { cardPart, readCards, tableOf } from '../objects/cards'

/** The object, if the caller may read it and it is not in the Trash (else 404: nobody learns a private object exists) */
async function readable(ctx: Ctx, { objectType, objectId }: LikeQuery) {
  const found = await accessOf(ctx, objectType, tableOf(objectType), objectId)
  if (!found || found.row.archived) throw notFound()
}

const likeJson = (row: typeof likes.$inferSelect): Like => ({ id: row.id, likedAt: row.createdAt.toISOString() })

/** Like an object the caller may read (their own too). `created`: false when they liked it already (nothing changes) */
export async function like(ctx: Ctx, input: LikeInput): Promise<{ like: Like; created: boolean }> {
  const me = userId(ctx)
  await socialLimit(ctx)
  await readable(ctx, input)
  const made = await ctx.db.insert(likes).values({ userId: me, objectType: input.objectType, objectId: input.objectId }).onConflictDoNothing().returning().get()
  if (made) return { like: likeJson(made), created: true }
  const row = await ctx.db
    .select()
    .from(likes)
    .where(and(eq(likes.userId, me), eq(likes.objectType, input.objectType), eq(likes.objectId, input.objectId)))
    .get()
  return { like: likeJson(row!), created: false }
}

/** Take a like back (nothing happens when there was none) */
export async function unlike(ctx: Ctx, query: LikeQuery): Promise<void> {
  await ctx.db.delete(likes).where(and(eq(likes.userId, userId(ctx)), eq(likes.objectType, query.objectType), eq(likes.objectId, query.objectId)))
}

/** An object's Like button: whether I like it and how many do (through likes_object_idx); only for an object I may read */
export async function likeState(ctx: Ctx, query: LikeQuery): Promise<LikeState> {
  const me = userId(ctx)
  await readable(ctx, query)
  const row = await ctx.db
    .select({ count: sql<number>`count(*)`, liked: sql<number>`coalesce(max(${likes.userId} = ${me}), 0)` })
    .from(likes)
    .where(and(eq(likes.objectType, query.objectType), eq(likes.objectId, query.objectId)))
    .get()
  return { liked: Number(row?.liked ?? 0) === 1, count: Number(row?.count ?? 0) }
}

/**
 * The objects I liked (the profile's Liked tab), newest like first, a page at a time: only the ones I may still read and not in the
 * Trash (a like of an object made private stays, and comes back when it is public again). `q` searches their titles. One query: each
 * table's likes through likes_user_idx, joined with their rows (UNION ALL), ordered by the like and cut to the page
 */
export async function myLikes(ctx: Ctx, page: PageParams, q?: string): Promise<Page<ProfileObject>> {
  const me = userId(ctx)
  const before = page.cursor ? decodeCursor(page.cursor) : null
  const limit = page.limit + 1
  const parts = LIKABLE.map((name) => {
    const t = tableOf(name)
    return cardPart(name, me, {
      join: sql` JOIN ${likes} ON ${likes.objectType} = ${name} AND ${likes.objectId} = ${t.id}`,
      where: sql` AND ${likes.userId} = ${me}${before ? sql` AND ${likes.id} < ${before}` : sql``}${q ? sql` AND ${contains(t.title, q)}` : sql``}`,
      sortKey: sql`${likes.id}`,
      orderLimit: sql`ORDER BY ${likes.id} DESC LIMIT ${limit}`,
    })
  })
  const rows = await readCards(ctx, me, parts, limit)
  const more = rows.length === limit
  const shown = more ? rows.slice(0, -1) : rows
  return { items: shown.map((r) => r.card), nextCursor: more ? encodeCursor(shown[shown.length - 1].sortKey) : null }
}

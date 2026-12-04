// Following people (docs/plans/40, 50). No approval: a follow only lets its follower invite the person to collaborate. Someone's lists
// are read by themselves and the people they collaborate with; anyone else gets 404 (nobody learns who follows whom).
//
//   GET    /api/follows?direction=&userId=&limit=&cursor=  someone's followers or the people they follow, newest first, with `mutual`
//   GET    /api/follows/counts?userId=                     how many follow them and how many they follow
//   GET    /api/follows/:id                                one follow the caller is in
//   POST   /api/follows { userId }                         follow (following them already changes nothing). SOCIAL_WRITES: 30 a minute
//   DELETE /api/follows/:id                                unfollow (with the invitations to them still pending), or remove a follower
import { followCountsQuery, followInput, followsFilter, rowId, SHAREABLE, type FollowCounts } from '@map/shared'
import type { Follow, FollowItem } from '@map/shared/v2'
import { and, eq, exists, getTableColumns, inArray, or, sql } from 'drizzle-orm'
import { alias, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core'
import { Hono } from 'hono'
import { z } from 'zod'
import { follows, invitations, objectRight, user } from '../db/schema'
import type { CrudCtx } from '../lib/crud/define'
import { HttpError, notFound } from '../lib/errors'
import { validate } from '../lib/validate'
import { requireAuth, type AuthedEnv } from '../middleware/auth'
import { ctxOf, keyset, limitPerPerson, pageOf, pageParams, SHARED } from './social'

const idParam = z.object({ id: rowId })

/** 30 follows and invitations a minute per person (the SOCIAL_WRITES binding, wrangler.jsonc): no database read */
export const socialLimit = (ctx: CrudCtx, env: AuthedEnv['Bindings']) =>
  limitPerPerson(env.SOCIAL_WRITES, ctx.user!.id, 'Too many at once. Please wait a minute and try again.')

/**
 * Whether `me` and `other` collaborate (docs/plans/40, U9): one of them has a right on a row of the other's. One read: the rights of
 * the two people (object_right's user index), each joined with its row's owner. Only asked when someone looks at another's lists
 */
export async function collaborate(ctx: CrudCtx, me: string, other: string): Promise<boolean> {
  const partner = sql`CASE WHEN ${objectRight.userId} = ${me} THEN ${other} ELSE ${me} END`
  const ownedBy = SHAREABLE.map((name) => {
    const res = SHARED[name]
    const c = getTableColumns(res.table) as Record<string, AnySQLiteColumn>
    return and(
      eq(objectRight.resource, name),
      exists(ctx.db.select({ one: sql`1` }).from(res.table).where(and(eq(c.id!, objectRight.rowId), eq(c.userId!, partner)))),
    )
  })
  const found = await ctx.db
    .select({ one: sql`1` })
    .from(objectRight)
    .where(and(inArray(objectRight.userId, [me, other]), or(...ownedBy)))
    .limit(1)
  return found.length > 0
}

/** Whose lists: the caller's, or a collaborator's; anyone else: 404 */
async function listOwner(ctx: CrudCtx, asked: string | undefined): Promise<string> {
  const me = ctx.user!.id
  if (asked === undefined || asked === me) return me
  if (!(await collaborate(ctx, me, asked))) throw notFound()
  return asked
}

const other = alias(user, 'other')
const back = alias(follows, 'back')

/** A follow I am in (as its follower or the person followed) */
const mineOrToMe = (me: string) => or(eq(follows.followerId, me), eq(follows.followeeId, me))

const followJson = (row: typeof follows.$inferSelect): Follow => ({
  id: row.id,
  followerId: row.followerId!,
  followeeId: row.followeeId,
  since: row.createdAt.toISOString(),
})

/** A follow that names a person who does not exist (the foreign key refused it): 400 */
function unknownUser(error: unknown): never {
  const text = `${error instanceof Error ? error.message : ''} ${(error as { cause?: Error })?.cause?.message ?? ''}`
  if (/FOREIGN KEY/i.test(text)) throw new HttpError(400, 'UNKNOWN_REFERENCE', 'Unknown person', [{ path: 'userId', message: 'Not found' }])
  throw error
}

export const followsRoutes = new Hono<AuthedEnv>()
  .use(requireAuth)
  // How many follow someone and how many they follow (themselves or a collaborator asks): one read, two counts on their indexes
  .get('/counts', validate('query', followCountsQuery), async (c) => {
    const ctx = ctxOf(c)
    const owner = await listOwner(ctx, c.req.valid('query').userId)
    const [row] = await ctx.db
      .select({
        followers: sql<number>`(SELECT count(*) FROM ${follows} WHERE ${follows.followeeId} = ${owner})`,
        following: sql<number>`(SELECT count(*) FROM ${follows} WHERE ${follows.followerId} = ${owner})`,
      })
      .from(sql`(SELECT 1)`)
    return c.json({ followers: Number(row?.followers ?? 0), following: Number(row?.following ?? 0) } satisfies FollowCounts, 200, {
      'Cache-Control': 'private, no-store',
    })
  })
  // Someone's followers (follows_followee_idx) or the people they follow (the follower's list index), newest first, each with whether
  // the follow goes back the other way too (the unique pair). One query
  .get('/', validate('query', pageParams.extend(followsFilter.shape)), async (c) => {
    const ctx = ctxOf(c)
    const query = c.req.valid('query')
    const owner = await listOwner(ctx, query.userId)
    const followers = query.direction === 'followers'
    // On Followers: the other person is the follower, and the follow goes back when the owner follows them; on Following, the reverse
    const otherId = followers ? follows.followerId : follows.followeeId
    const page = keyset(follows.createdAt, follows.id, 'desc', query)
    const rows = await ctx.db
      .select({ id: follows.id, createdAt: follows.createdAt, userId: other.id, name: other.name, image: other.image, back: back.id })
      .from(follows)
      .innerJoin(other, eq(other.id, otherId))
      .leftJoin(
        back,
        followers
          ? and(eq(back.followerId, owner), eq(back.followeeId, follows.followerId))
          : and(eq(back.followerId, follows.followeeId), eq(back.followeeId, owner)),
      )
      .where(and(followers ? eq(follows.followeeId, owner) : eq(follows.followerId, owner), page.after))
      .orderBy(...page.order)
      .limit(page.limit)
    return c.json(
      pageOf(
        rows,
        query.limit,
        (r) => r,
        (r): FollowItem => ({ id: r.id, user: { id: r.userId, name: r.name, image: r.image }, since: r.createdAt.toISOString(), mutual: r.back !== null }),
      ),
      200,
      { 'Cache-Control': 'private, no-store' },
    )
  })
  .get('/:id', validate('param', idParam), async (c) => {
    const ctx = ctxOf(c)
    const [row] = await ctx.db
      .select()
      .from(follows)
      .where(and(eq(follows.id, c.req.valid('param').id), mineOrToMe(ctx.user!.id)))
      .limit(1)
    if (!row) throw notFound()
    return c.json(followJson(row))
  })
  .post('/', validate('json', followInput), async (c) => {
    const ctx = ctxOf(c)
    const me = ctx.user!.id
    const { userId } = c.req.valid('json')
    if (userId === me) throw new HttpError(400, 'VALIDATION_FAILED', 'Invalid input', [{ path: 'userId', message: 'You cannot follow yourself' }])
    await socialLimit(ctx, c.env)
    const made = await ctx.db
      .insert(follows)
      .values({ id: crypto.randomUUID(), followerId: me, followeeId: userId, createdAt: new Date() })
      .onConflictDoNothing()
      .returning()
      .catch(unknownUser)
    const row =
      made[0] ??
      (await ctx.db
        .select()
        .from(follows)
        .where(and(eq(follows.followerId, me), eq(follows.followeeId, userId)))
        .limit(1))[0]
    return c.json(followJson(row!), 201)
  })
  .delete('/:id', validate('param', idParam), async (c) => {
    const ctx = ctxOf(c)
    const me = ctx.user!.id
    const { id } = c.req.valid('param')
    // Unfollowing: the invitations I sent them that are still pending go first (the follow is still there to name them)
    const [, gone] = (await ctx.db.batch([
      ctx.db
        .delete(invitations)
        .where(
          and(
            eq(invitations.senderId, me),
            eq(invitations.status, 'pending'),
            eq(invitations.recipientId, sql`(SELECT ${follows.followeeId} FROM ${follows} WHERE ${follows.id} = ${id} AND ${follows.followerId} = ${me})`),
          ),
        ),
      ctx.db.delete(follows).where(and(eq(follows.id, id), mineOrToMe(me))).returning({ id: follows.id }),
    ])) as [unknown, { id: string }[]]
    if (gone.length === 0) throw notFound()
    return c.body(null, 204)
  })

// Comments below an article (docs/plans/37, 50): everyone who can read the article reads and writes them. A reply is a comment with a
// parent, up to COMMENT_DEPTH levels; a reply to a comment of the last level goes under that comment's parent. A comment is edited by its
// author, and deleted (with every level under it, by the foreign key) by its author or the article's owner.
//
//   GET    /api/comments?articleId=&parentId=&limit=&cursor=  one level: the top comments newest first, or a comment's replies oldest first
//   GET    /api/comments/:id
//   POST   /api/comments { articleId, parentId?, content }    COMMENTS: 10 a minute per person
//   PATCH  /api/comments/:id { content }                      its author
//   DELETE /api/comments/:id                                  its author or the article's owner
import { COMMENT_DEPTH, commentUpdate, rowId, type Author, type ItemAccess } from '@map/shared'
import { commentFilter, commentInput, type Comment } from '@map/shared/v2'
import { and, eq, isNull, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { articles, comments, objectRight, user } from '../db/schema'
import type { CrudCtx } from '../lib/crud/define'
import { forbidden, HttpError, notFound } from '../lib/errors'
import { validate } from '../lib/validate'
import { requireAuth, type AuthedEnv } from '../middleware/auth'
import { articleAccess, articleAccessColumns, articleRightJoin, authorOf, ctxOf, keyset, limitPerPerson, meAsAuthor, pageOf, pageParams } from './social'

const idParam = z.object({ id: rowId })
const noStore = { 'Cache-Control': 'private, no-store' }

type Row = typeof comments.$inferSelect

function toComment(row: Row, author: Author | null, access: ItemAccess, me: string): Comment {
  const mine = row.userId === me
  return {
    id: row.id,
    articleId: row.articleId!,
    parentId: row.parentId,
    depth: row.depth,
    author,
    content: row.content,
    replyCount: row.replyCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    edited: row.updatedAt.getTime() > row.createdAt.getTime(),
    can: { edit: mine, remove: mine || access === 'owner' },
  }
}

/** The article and the caller's right on it (not run: it goes in a batch with the page it guards) */
const articleAccessQuery = (ctx: CrudCtx, articleId: string) =>
  ctx.db.select(articleAccessColumns).from(articles).leftJoin(objectRight, articleRightJoin(ctx.user!.id)).where(eq(articles.id, articleId)).limit(1)

/**
 * A comment, its author and the caller's access to its article, in one query: the comment, its article and its author (primary keys)
 * and the caller's right (unique index). null when it is gone or the article is not readable
 */
async function commentWithAccess(ctx: CrudCtx, id: string) {
  const me = ctx.user!.id
  const [found] = await ctx.db
    .select({ comment: comments, name: user.name, image: user.image, ...articleAccessColumns })
    .from(comments)
    .innerJoin(articles, eq(articles.id, comments.articleId))
    .leftJoin(objectRight, articleRightJoin(me))
    .leftJoin(user, eq(user.id, comments.userId))
    .where(eq(comments.id, id))
    .limit(1)
  if (!found) return null
  const access = articleAccess(found, me)
  return access ? { row: found.comment, author: authorOf(found.comment.userId, found.name, found.image), access, me } : null
}

// Where a reply goes: under the comment it answers, or, when that one is at the last level, under its parent (at the last level too)
const placedUnder = sql`CASE WHEN ${comments.depth} >= ${COMMENT_DEPTH} THEN ${comments.parentId} ELSE ${comments.id} END`
const parentRow = (articleId: string, parentId: string) => and(eq(comments.id, parentId), eq(comments.articleId, articleId))

export const commentsRoutes = new Hono<AuthedEnv>()
  .use(requireAuth)
  .get('/', validate('query', pageParams.extend(commentFilter.shape)), async (c) => {
    const ctx = ctxOf(c)
    const query = c.req.valid('query')
    const top = query.parentId === undefined
    // Through the list index (article_id, parent_id, created_at, id)
    const page = keyset(comments.createdAt, comments.id, top ? 'desc' : 'asc', query)
    const pageQuery = ctx.db
      .select({ comment: comments, name: user.name, image: user.image })
      .from(comments)
      .leftJoin(user, eq(user.id, comments.userId))
      .where(and(eq(comments.articleId, query.articleId), top ? isNull(comments.parentId) : eq(comments.parentId, query.parentId!), page.after))
      .orderBy(...page.order)
      .limit(page.limit)
    // The article's access and the page in one batch: the page is thrown away when the caller can't read the article
    const [found, rows] = await ctx.db.batch([articleAccessQuery(ctx, query.articleId), pageQuery])
    const me = ctx.user!.id
    const access = found[0] ? articleAccess(found[0], me) : null
    if (!access) throw notFound('Article not found')
    return c.json(
      pageOf(
        rows,
        query.limit,
        (r) => r.comment,
        (r) => toComment(r.comment, authorOf(r.comment.userId, r.name, r.image), access, me),
      ),
      200,
      noStore,
    )
  })
  .get('/:id', validate('param', idParam), async (c) => {
    const found = await commentWithAccess(ctxOf(c), c.req.valid('param').id)
    if (!found) throw notFound()
    return c.json(toComment(found.row, found.author, found.access, found.me), 200, noStore)
  })
  .post('/', validate('json', commentInput), async (c) => {
    const ctx = ctxOf(c)
    const input = c.req.valid('json')
    const me = ctx.user!.id
    await limitPerPerson(c.env.COMMENTS, me, 'Too many comments. Please wait a minute and try again.')
    const [found] = await articleAccessQuery(ctx, input.articleId)
    const access = found ? articleAccess(found, me) : null
    if (!access) throw notFound('Article not found')
    const now = new Date()
    const id = crypto.randomUUID()
    if (input.parentId === undefined) {
      const [row] = await ctx.db
        .insert(comments)
        .values({ id, articleId: input.articleId, userId: me, content: input.content, createdAt: now, updatedAt: now })
        .returning()
      return c.json(toComment(row!, meAsAuthor(c), access, me), 201)
    }
    // A reply: made from its parent's row, and the parent's count goes up, in one batch, with no read of the parent first. Nothing
    // made: the parent is not a comment of this article
    const [made] = (await ctx.db.batch([
      ctx.db
        .insert(comments)
        .select(
          ctx.db
            // Every column, in the table's order (drizzle's insert … select needs them all)
            .select({
              id: sql`${id}`.as('id'),
              articleId: comments.articleId,
              userId: sql`${me}`.as('user_id'),
              parentId: sql`${placedUnder}`.as('parent_id'),
              depth: sql`min(${comments.depth} + 1, ${COMMENT_DEPTH})`.as('depth'),
              content: sql`${input.content}`.as('content'),
              replyCount: sql`0`.as('reply_count'),
              createdAt: sql`${now.getTime()}`.as('created_at'),
              updatedAt: sql`${now.getTime()}`.as('updated_at'),
            })
            .from(comments)
            .where(parentRow(input.articleId, input.parentId)),
        )
        .returning(),
      ctx.db
        .update(comments)
        // (updated_at kept: a reply does not make its parent "edited")
        .set({ replyCount: sql`${comments.replyCount} + 1`, updatedAt: sql`${comments.updatedAt}` })
        .where(eq(comments.id, sql`(SELECT ${placedUnder} FROM ${comments} WHERE ${parentRow(input.articleId, input.parentId)})`)),
    ])) as [Row[], unknown]
    if (made.length === 0) throw new HttpError(400, 'UNKNOWN_REFERENCE', 'Unknown parentId', [{ path: 'parentId', message: 'Not found' }])
    return c.json(toComment(made[0]!, meAsAuthor(c), access, me), 201)
  })
  .patch('/:id', validate('param', idParam), validate('json', commentUpdate), async (c) => {
    const ctx = ctxOf(c)
    const { id } = c.req.valid('param')
    const found = await commentWithAccess(ctx, id)
    if (!found) throw notFound()
    if (found.row.userId !== found.me) throw forbidden()
    const [row] = await ctx.db
      .update(comments)
      .set({ content: c.req.valid('json').content, updatedAt: new Date() })
      .where(and(eq(comments.id, id), eq(comments.userId, found.me)))
      .returning()
    if (!row) throw notFound()
    return c.json(toComment(row, found.author, found.access, found.me))
  })
  .delete('/:id', validate('param', idParam), async (c) => {
    const ctx = ctxOf(c)
    const { id } = c.req.valid('param')
    const found = await commentWithAccess(ctx, id)
    if (!found) throw notFound()
    if (!toComment(found.row, null, found.access, found.me).can.remove) throw forbidden()
    // Every level under it goes with it (the foreign key); its parent has one reply less
    const parent = found.row.parentId
    const [gone] = (await ctx.db.batch([
      ctx.db.delete(comments).where(eq(comments.id, id)).returning({ id: comments.id }),
      ...(parent !== null
        ? [
            ctx.db
              .update(comments)
              .set({ replyCount: sql`max(${comments.replyCount} - 1, 0)`, updatedAt: sql`${comments.updatedAt}` })
              .where(eq(comments.id, parent)),
          ]
        : []),
    ] as [never, ...never[]])) as unknown as [{ id: string }[]]
    if (gone.length === 0) throw notFound()
    return c.body(null, 204)
  })

// An article's messages (docs/plans/34, 50) and their replies (37). Everyone who may read the article reads them; its editors and
// owner write them. What the caller may do with each is decided here and sent as `can`; the article's access is read in the same query
// as the message (lib/crud/share.ts's rule: owner; nobody else while it is in the Trash; a right's role; reader when public).
//
//   GET    /api/messages?articleId=&exclude=&limit=&cursor=  "Not in the text": the article's messages but those, newest first (editors)
//   GET    /api/messages/:id                                 one message (its words were clicked), with its newest replies
//   POST   /api/messages · /api/messages/import              one, or an article's old messages at once (editors)
//   PATCH  /api/messages/:id                                 its text (its author, while they can edit the article), or Done
//   DELETE /api/messages/:id                                 its author or the article's owner
//
//   GET    /api/message-replies?messageId=&cursor=           a message's earlier replies, newest first
//   POST · PATCH /:id · DELETE /:id                          editors write; the author edits; the author or the article's owner deletes
import { MESSAGE_REPLIES_PAGE, messageReplyUpdate, messageUpdate, rowId, type Author, type ItemAccess } from '@map/shared'
import { messageFilter, messageImport, messageInput, messageReplyFilter, messageReplyInput, type Message, type MessageReply } from '@map/shared/v2'
import { and, eq, notInArray, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { articles, messageReplies, messages, objectRight, user } from '../db/schema'
import type { CrudCtx } from '../lib/crud/define'
import { forbidden, HttpError, notFound } from '../lib/errors'
import { validate } from '../lib/validate'
import { requireAuth, type AuthedEnv } from '../middleware/auth'
import { articleAccess, articleAccessColumns, articleRightJoin, authorOf, ctxOf, editsArticle, keyset, meAsAuthor, pageOf, pageParams } from './social'

const idParam = z.object({ id: rowId })
const noStore = { 'Cache-Control': 'private, no-store' }

type Row = typeof messages.$inferSelect
type ReplyRow = typeof messageReplies.$inferSelect

/**
 * What the caller may do with a message: edit its text (its author, while they can edit the article), Done (its author, the
 * article's editors and owner), delete (its author and the article's owner), reply (the article's editors and owner)
 */
function canOf(row: Row, access: ItemAccess, me: string): Message['can'] {
  const mine = row.userId === me
  return { edit: mine && editsArticle(access), done: mine || editsArticle(access), remove: mine || access === 'owner', reply: editsArticle(access) }
}

const toMessage = (row: Row, author: Author | null, access: ItemAccess, me: string): Message => ({
  id: row.id,
  articleId: row.articleId!,
  author,
  title: row.title,
  content: row.content,
  done: row.doneAt !== null,
  doneAt: row.doneAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  can: canOf(row, access, me),
})

function toReply(row: ReplyRow, author: Author | null, access: ItemAccess, me: string): MessageReply {
  const mine = row.userId === me
  return {
    id: row.id,
    messageId: row.messageId!,
    author,
    content: row.content,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    can: { edit: mine && editsArticle(access), remove: mine || access === 'owner' },
  }
}

/** A page of a message's replies with their authors, newest first (not run: it may go in a batch). message_replies' list index */
function repliesQuery(ctx: CrudCtx, messageId: string, page: { limit: number; cursor?: string }) {
  const k = keyset(messageReplies.createdAt, messageReplies.id, 'desc', page)
  return ctx.db
    .select({ reply: messageReplies, name: user.name, image: user.image })
    .from(messageReplies)
    .leftJoin(user, eq(user.id, messageReplies.userId))
    .where(and(eq(messageReplies.messageId, messageId), k.after))
    .orderBy(...k.order)
    .limit(k.limit)
}

type ReplyRows = Awaited<ReturnType<typeof repliesQuery>>
const repliesPage = (rows: ReplyRows, limit: number, access: ItemAccess, me: string) =>
  pageOf(
    rows,
    limit,
    (r) => r.reply,
    (r) => toReply(r.reply, authorOf(r.reply.userId, r.name, r.image), access, me),
  )

/**
 * A message, its author and the caller's access to its article, in one query: the message and its article (primary keys), the
 * caller's right (object_right's unique index), the author (primary key). Not run: get() batches it with the replies
 */
const messageAccessQuery = (ctx: CrudCtx, id: string) =>
  ctx.db
    .select({ message: messages, name: user.name, image: user.image, ...articleAccessColumns })
    .from(messages)
    .innerJoin(articles, eq(articles.id, messages.articleId))
    .leftJoin(objectRight, articleRightJoin(ctx.user!.id))
    .leftJoin(user, eq(user.id, messages.userId))
    .where(eq(messages.id, id))
    .limit(1)

type AccessRow = Awaited<ReturnType<typeof messageAccessQuery>>[number]

function withAccess(ctx: CrudCtx, found: AccessRow | undefined) {
  if (!found) return null
  const me = ctx.user!.id
  const access = articleAccess(found, me)
  return access ? { row: found.message, author: authorOf(found.message.userId, found.name, found.image), access, me } : null
}

/** A message, its author and the caller's access (one query); null when it is gone or the caller can't read the article */
const messageWithAccess = async (ctx: CrudCtx, id: string) => withAccess(ctx, (await messageAccessQuery(ctx, id))[0])

/** The caller's access to an article they can edit (they write and list its messages): one query; 404 otherwise */
async function editableArticle(ctx: CrudCtx, articleId: string): Promise<ItemAccess> {
  const [found] = await ctx.db
    .select(articleAccessColumns)
    .from(articles)
    .leftJoin(objectRight, articleRightJoin(ctx.user!.id))
    .where(eq(articles.id, articleId))
    .limit(1)
  const access = found ? articleAccess(found, ctx.user!.id) : null
  if (!editsArticle(access)) throw notFound('Article not found')
  return access!
}

/** A reply, its author and the caller's access to its message's article, in one query (primary keys and the right's unique index) */
async function replyWithAccess(ctx: CrudCtx, id: string) {
  const me = ctx.user!.id
  const [found] = await ctx.db
    .select({ reply: messageReplies, name: user.name, image: user.image, ...articleAccessColumns })
    .from(messageReplies)
    .innerJoin(messages, eq(messages.id, messageReplies.messageId))
    .innerJoin(articles, eq(articles.id, messages.articleId))
    .leftJoin(objectRight, articleRightJoin(me))
    .leftJoin(user, eq(user.id, messageReplies.userId))
    .where(eq(messageReplies.id, id))
    .limit(1)
  if (!found) return null
  const access = articleAccess(found, me)
  return access ? { row: found.reply, author: authorOf(found.reply.userId, found.name, found.image), access, me } : null
}

/** D1 binds at most 100 values in one statement: a message binds 7 (id, article, author, title, text, two dates) */
const ROWS_PER_INSERT = 12

export const messagesRoutes = new Hono<AuthedEnv>()
  .use(requireAuth)
  // The article's old messages (title and text in their links) made into rows by its editor, in their order: all made, or none
  .post('/import', validate('json', messageImport), async (c) => {
    const ctx = ctxOf(c)
    const input = c.req.valid('json')
    const access = await editableArticle(ctx, input.articleId)
    const me = ctx.user!.id
    const start = Date.now()
    // one millisecond apart, so the order of the items is the order of their dates (lists are by date)
    const rows = input.items.map((item, i) => {
      const at = new Date(start + i)
      return { id: crypto.randomUUID(), articleId: input.articleId, userId: me, title: item.title ?? '', content: item.content ?? '', createdAt: at, updatedAt: at }
    })
    const parts: (typeof rows)[] = []
    for (let i = 0; i < rows.length; i += ROWS_PER_INSERT) parts.push(rows.slice(i, i + ROWS_PER_INSERT))
    const [first, ...rest] = parts.map((part) => ctx.db.insert(messages).values(part).returning())
    const made = ((await ctx.db.batch([first!, ...rest])) as Row[][]).flat()
    const order = new Map(rows.map((r, i) => [r.id, i]))
    made.sort((a, b) => order.get(a.id)! - order.get(b.id)!)
    return c.json(
      made.map((row) => toMessage(row, meAsAuthor(c), access, me)),
      201,
    )
  })
  .get('/', validate('query', pageParams.extend(messageFilter.shape)), async (c) => {
    const ctx = ctxOf(c)
    const query = c.req.valid('query')
    const access = await editableArticle(ctx, query.articleId)
    const page = keyset(messages.createdAt, messages.id, 'desc', query)
    const rows = await ctx.db
      .select({ message: messages, name: user.name, image: user.image })
      .from(messages)
      .leftJoin(user, eq(user.id, messages.userId))
      .where(
        and(
          eq(messages.articleId, query.articleId),
          // The ids as one JSON value (up to MESSAGE_EXCLUDE_MAX of them: D1 binds at most 100 values in a statement)
          query.exclude.length > 0 ? notInArray(messages.id, sql`(SELECT value FROM json_each(${JSON.stringify(query.exclude)}))`) : undefined,
          page.after,
        ),
      )
      .orderBy(...page.order)
      .limit(page.limit)
    const me = ctx.user!.id
    return c.json(
      pageOf(
        rows,
        query.limit,
        (r) => r.message,
        (r) => toMessage(r.message, authorOf(r.message.userId, r.name, r.image), access, me),
      ),
      200,
      noStore,
    )
  })
  // With its newest replies, in the same batch (docs/plans/37): opening a message is one request and one round trip
  .get('/:id', validate('param', idParam), async (c) => {
    const ctx = ctxOf(c)
    const { id } = c.req.valid('param')
    const page = { limit: MESSAGE_REPLIES_PAGE }
    const [rows, replies] = await ctx.db.batch([messageAccessQuery(ctx, id), repliesQuery(ctx, id, page)])
    const found = withAccess(ctx, rows[0])
    if (!found) throw notFound()
    const { items, nextCursor } = repliesPage(replies, page.limit, found.access, found.me)
    return c.json({ ...toMessage(found.row, found.author, found.access, found.me), replies: items, repliesCursor: nextCursor } satisfies Message, 200, noStore)
  })
  .post('/', validate('json', messageInput), async (c) => {
    const ctx = ctxOf(c)
    const input = c.req.valid('json')
    const access = await editableArticle(ctx, input.articleId)
    const now = new Date()
    const [row] = await ctx.db
      .insert(messages)
      .values({ id: crypto.randomUUID(), articleId: input.articleId, userId: ctx.user!.id, title: input.title, content: input.content, createdAt: now, updatedAt: now })
      .returning()
    return c.json(toMessage(row!, meAsAuthor(c), access, ctx.user!.id), 201)
  })
  .patch('/:id', validate('param', idParam), validate('json', messageUpdate), async (c) => {
    const ctx = ctxOf(c)
    const { id } = c.req.valid('param')
    const input = c.req.valid('json')
    const found = await messageWithAccess(ctx, id)
    if (!found) throw notFound()
    const can = canOf(found.row, found.access, found.me)
    const text = input.title !== undefined || input.content !== undefined
    if ((text && !can.edit) || (input.done !== undefined && !can.done)) throw forbidden()
    // A message is never left without both (the table's CHECK): the field not sent keeps its value
    if (text && (input.title ?? found.row.title) === '' && (input.content ?? found.row.content).trim() === '') {
      throw new HttpError(400, 'VALIDATION_FAILED', 'Invalid input', [{ path: 'title', message: 'Needs a title or a text' }])
    }
    const changes = {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.content !== undefined ? { content: input.content } : {}),
      ...(input.done === true ? { doneBy: found.me, doneAt: new Date() } : input.done === false ? { doneBy: null, doneAt: null } : {}),
    }
    if (Object.keys(changes).length === 0) return c.json(toMessage(found.row, found.author, found.access, found.me))
    const [row] = await ctx.db
      .update(messages)
      .set({ ...changes, updatedAt: new Date() })
      .where(eq(messages.id, id))
      .returning()
    if (!row) throw notFound()
    return c.json(toMessage(row, found.author, found.access, found.me))
  })
  .delete('/:id', validate('param', idParam), async (c) => {
    const ctx = ctxOf(c)
    const { id } = c.req.valid('param')
    const found = await messageWithAccess(ctx, id)
    if (!found) throw notFound()
    if (!canOf(found.row, found.access, found.me).remove) throw forbidden()
    // its replies go with it (foreign key)
    const gone = await ctx.db.delete(messages).where(eq(messages.id, id)).returning({ id: messages.id })
    if (gone.length === 0) throw notFound()
    return c.body(null, 204)
  })

export const messageRepliesRoutes = new Hono<AuthedEnv>()
  .use(requireAuth)
  .get('/', validate('query', pageParams.extend(messageReplyFilter.shape)), async (c) => {
    const ctx = ctxOf(c)
    const query = c.req.valid('query')
    const found = await messageWithAccess(ctx, query.messageId)
    if (!found) throw notFound('Message not found')
    return c.json(repliesPage(await repliesQuery(ctx, query.messageId, query), query.limit, found.access, found.me), 200, noStore)
  })
  .get('/:id', validate('param', idParam), async (c) => {
    const found = await replyWithAccess(ctxOf(c), c.req.valid('param').id)
    if (!found) throw notFound()
    return c.json(toReply(found.row, found.author, found.access, found.me), 200, noStore)
  })
  .post('/', validate('json', messageReplyInput), async (c) => {
    const ctx = ctxOf(c)
    const input = c.req.valid('json')
    const found = await messageWithAccess(ctx, input.messageId)
    if (!found) throw notFound('Message not found')
    if (!editsArticle(found.access)) throw forbidden("Only the article's editors reply to its messages")
    const now = new Date()
    const [row] = await ctx.db
      .insert(messageReplies)
      .values({ id: crypto.randomUUID(), messageId: input.messageId, userId: found.me, content: input.content, createdAt: now, updatedAt: now })
      .returning()
    return c.json(toReply(row!, meAsAuthor(c), found.access, found.me), 201)
  })
  .patch('/:id', validate('param', idParam), validate('json', messageReplyUpdate), async (c) => {
    const ctx = ctxOf(c)
    const { id } = c.req.valid('param')
    const found = await replyWithAccess(ctx, id)
    if (!found) throw notFound()
    if (!toReply(found.row, found.author, found.access, found.me).can.edit) throw forbidden()
    const [row] = await ctx.db
      .update(messageReplies)
      .set({ content: c.req.valid('json').content, updatedAt: new Date() })
      .where(eq(messageReplies.id, id))
      .returning()
    if (!row) throw notFound()
    return c.json(toReply(row, found.author, found.access, found.me))
  })
  .delete('/:id', validate('param', idParam), async (c) => {
    const ctx = ctxOf(c)
    const { id } = c.req.valid('param')
    const found = await replyWithAccess(ctx, id)
    if (!found) throw notFound()
    if (!toReply(found.row, found.author, found.access, found.me).can.remove) throw forbidden()
    const gone = await ctx.db.delete(messageReplies).where(eq(messageReplies.id, id)).returning({ id: messageReplies.id })
    if (gone.length === 0) throw notFound()
    return c.body(null, 204)
  })

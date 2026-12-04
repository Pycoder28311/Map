// Invitations (docs/plans/40, 50): one table for every kind. Only `collaboration` exists: the creator of an item invites a person they
// follow to be a collaborator on it with a role; accepting gives them that right (object_right).
//
//   GET    /api/invitations?box=&status=&type=&objectType=&objectId=  my inbox or the ones I sent, newest first, a page at a time
//   GET    /api/invitations/pending-count                             the inbox badge
//   GET    /api/invitations/:id                                       one I sent or received
//   POST   /api/invitations                                           send (the kind's checks first). SOCIAL_WRITES: 30 a minute
//   PATCH  /api/invitations/:id { status }                            the recipient answers a pending one
//   DELETE /api/invitations/:id                                       the sender unsends a pending one
import { INVITABLE, INVITATION_PAYLOADS, invitationAnswer, rowId, type InvitableName, type InvitationStatus, type InvitationType } from '@map/shared'
import { invitationInput, invitationsFilter, type InvitationInput, type InvitationItem } from '@map/shared/v2'
import { and, eq, exists, getTableColumns, or, sql, type SQL } from 'drizzle-orm'
import { alias, type AnySQLiteColumn, type SQLiteTable } from 'drizzle-orm/sqlite-core'
import { Hono } from 'hono'
import { z } from 'zod'
import { follows, invitations, objectRight, user } from '../db/schema'
import type { CrudCtx } from '../lib/crud/define'
import { HttpError, notFound } from '../lib/errors'
import { validate } from '../lib/validate'
import { requireAuth, type AuthedEnv } from '../middleware/auth'
import { socialLimit } from './follows'
import { ctxOf, keyset, pageOf, pageParams, SHARED } from './social'

const idParam = z.object({ id: rowId })
const colsOf = (name: InvitableName) => getTableColumns(SHARED[name].table) as Record<string, AnySQLiteColumn>

type Collaboration = Extract<InvitationInput, { type: 'collaboration' }>

/**
 * Sending a collaboration invitation: in one read, the item is mine and not in my Trash, I follow the person, and they are not on it
 * already. Not mine (or gone): 404; not following: 403 NOT_FOLLOWING; on it already: 409 ALREADY_COLLABORATOR
 */
async function checkCollaborationSend(ctx: CrudCtx, input: Collaboration) {
  const me = ctx.user!.id
  const table = SHARED[input.objectType].table
  const c = colsOf(input.objectType)
  const [found] = await ctx.db
    .select({
      owner: c.userId!,
      archived: c.archived!,
      following: sql<number>`${exists(ctx.db.select({ one: sql`1` }).from(follows).where(and(eq(follows.followerId, me), eq(follows.followeeId, input.recipientId))))}`,
      already: sql<number>`${exists(
        ctx.db
          .select({ one: sql`1` })
          .from(objectRight)
          .where(and(eq(objectRight.resource, input.objectType), eq(objectRight.rowId, input.objectId), eq(objectRight.userId, input.recipientId))),
      )}`,
    })
    .from(table)
    .where(eq(c.id!, input.objectId))
    .limit(1)
  if (!found || found.owner !== me || found.archived) throw notFound()
  if (!Number(found.following)) throw new HttpError(403, 'NOT_FOLLOWING', 'You can invite only people you follow')
  if (Number(found.already)) throw new HttpError(409, 'ALREADY_COLLABORATOR', 'They are a collaborator already: change their role instead')
}

/**
 * Accepting: the right, written only while the invitation is still pending and mine, and its item is still its sender's and not in
 * the Trash. One statement, run in the same batch before the invitation's status changes (so a second Accept writes nothing). Answers
 * the right's id, or no row
 */
function collaborationAcceptStatement(ctx: CrudCtx, invitationId: string, objectType: InvitableName) {
  const me = ctx.user!.id
  const table = SHARED[objectType].table
  const c = colsOf(objectType)
  return ctx.db
    .insert(objectRight)
    .select(
      ctx.db
        // every column, in the table's order (drizzle's insert … select needs them all)
        .select({
          id: sql`${crypto.randomUUID()}`.as('id'),
          resource: invitations.objectType,
          rowId: invitations.objectId,
          userId: invitations.recipientId,
          role: sql`json_extract(${invitations.payload}, '$.role')`.as('role'),
          grantedBy: invitations.senderId,
          createdAt: sql`${Date.now()}`.as('created_at'),
        })
        .from(invitations)
        .innerJoin(table, eq(c.id!, invitations.objectId))
        .where(
          and(
            eq(invitations.id, invitationId),
            eq(invitations.recipientId, me),
            eq(invitations.status, 'pending'),
            eq(invitations.objectType, objectType),
            eq(c.userId!, invitations.senderId),
            eq(c.archived!, false),
          ),
        ),
    )
    .onConflictDoUpdate({ target: [objectRight.resource, objectRight.rowId, objectRight.userId], set: { role: sql`excluded.role` } })
    .returning({ id: objectRight.id })
}

/**
 * What each kind does its own way: the checks before it is sent, and the statement accepting it runs (before the status changes, in
 * one batch; it answers a row when it did its work). A new kind adds an entry here
 */
const KINDS: Record<
  InvitationType,
  { send: (ctx: CrudCtx, input: InvitationInput) => Promise<void>; accept: (ctx: CrudCtx, id: string, objectType: InvitableName) => ReturnType<typeof collaborationAcceptStatement> }
> = {
  collaboration: { send: checkCollaborationSend, accept: collaborationAcceptStatement },
}

const sender = alias(user, 'sender')
const recipient = alias(user, 'recipient')
/** Each table an invitation can be about under its own name, joined on the invitations that point at it (for its title) */
const items = INVITABLE.map((name) => {
  const table = alias(SHARED[name].table as SQLiteTable, `inv_${name}`)
  return { name, table, cols: getTableColumns(table) as Record<string, AnySQLiteColumn> }
})
const titleOf = sql<string | null>`coalesce(${sql.join(
  items.map((j) => sql`${j.cols.title!}`),
  sql`, `,
)})`

/** Invitations with both people and their item's title, in a query to finish (where, order, limit) */
function select(ctx: CrudCtx) {
  const base = ctx.db
    .select({
      id: invitations.id,
      type: invitations.type,
      status: invitations.status,
      createdAt: invitations.createdAt,
      answeredAt: invitations.answeredAt,
      objectType: invitations.objectType,
      objectId: invitations.objectId,
      payload: invitations.payload,
      senderId: sender.id,
      senderName: sender.name,
      senderImage: sender.image,
      recipientId: recipient.id,
      recipientName: recipient.name,
      recipientImage: recipient.image,
      title: titleOf,
    })
    .from(invitations)
    .innerJoin(sender, eq(sender.id, invitations.senderId))
    .innerJoin(recipient, eq(recipient.id, invitations.recipientId))
    .$dynamic()
  return items.reduce((q, { name, table, cols }) => q.leftJoin(table, and(eq(invitations.objectType, name), eq(cols.id!, invitations.objectId))), base)
}

type Row = Awaited<ReturnType<ReturnType<typeof select>['limit']>>[number]

const toItem = (r: Row): InvitationItem => ({
  id: r.id,
  type: r.type as InvitationType,
  status: r.status as InvitationStatus,
  createdAt: r.createdAt.toISOString(),
  answeredAt: r.answeredAt ? r.answeredAt.toISOString() : null,
  from: { id: r.senderId, name: r.senderName, image: r.senderImage },
  to: { id: r.recipientId, name: r.recipientName, image: r.recipientImage },
  object: r.objectType && r.objectId !== null ? { type: r.objectType as InvitableName, id: r.objectId, title: r.title ?? '' } : null,
  payload: (typeof r.payload === 'string' ? JSON.parse(r.payload) : r.payload) as InvitationItem['payload'],
})

/** One invitation I sent or received */
async function one(ctx: CrudCtx, id: string): Promise<InvitationItem | null> {
  const me = ctx.user!.id
  const [row] = await select(ctx)
    .where(and(eq(invitations.id, id), or(eq(invitations.senderId, me), eq(invitations.recipientId, me))))
    .limit(1)
  return row ? toItem(row) : null
}

/** An invitation that names a person who does not exist (the foreign key), or one pending already (the partial unique index) */
function writeError(error: unknown): never {
  const text = `${error instanceof Error ? error.message : ''} ${(error as { cause?: Error })?.cause?.message ?? ''}`
  if (/FOREIGN KEY/i.test(text)) throw new HttpError(400, 'UNKNOWN_REFERENCE', 'Unknown person', [{ path: 'recipientId', message: 'Not found' }])
  if (/UNIQUE/i.test(text)) throw new HttpError(409, 'ALREADY_INVITED', 'They have an invitation for this already')
  throw error
}

const notAvailable = () => new HttpError(410, 'NOT_AVAILABLE', 'This item is no longer available')
const noStore = { 'Cache-Control': 'private, no-store' }

export const invitationsRoutes = new Hono<AuthedEnv>()
  .use(requireAuth)
  // The inbox badge: one count on invitations_recipient_idx
  .get('/pending-count', async (c) => {
    const ctx = ctxOf(c)
    const [row] = await ctx.db
      .select({ count: sql<number>`count(*)` })
      .from(invitations)
      .where(and(eq(invitations.recipientId, ctx.user!.id), eq(invitations.status, 'pending')))
    return c.json({ count: Number(row?.count ?? 0) }, 200, noStore)
  })
  // My inbox (invitations_recipient_idx) or the ones I sent (the sender's index), optionally of one status, kind or item
  .get('/', validate('query', pageParams.and(invitationsFilter)), async (c) => {
    const ctx = ctxOf(c)
    const me = ctx.user!.id
    const query = c.req.valid('query')
    const page = keyset(invitations.createdAt, invitations.id, 'desc', query)
    const where: SQL | undefined = and(
      query.box === 'inbox' ? eq(invitations.recipientId, me) : eq(invitations.senderId, me),
      query.status ? eq(invitations.status, query.status) : undefined,
      query.type ? eq(invitations.type, query.type) : undefined,
      query.objectType ? eq(invitations.objectType, query.objectType) : undefined,
      query.objectId !== undefined ? eq(invitations.objectId, query.objectId) : undefined,
      page.after,
    )
    const rows = await select(ctx)
      .where(where)
      .orderBy(...page.order)
      .limit(page.limit)
    return c.json(
      pageOf(rows, query.limit, (r) => r, toItem),
      200,
      noStore,
    )
  })
  .get('/:id', validate('param', idParam), async (c) => {
    const found = await one(ctxOf(c), c.req.valid('param').id)
    if (!found) throw notFound()
    return c.json(found, 200, noStore)
  })
  .post('/', validate('json', invitationInput), async (c) => {
    const ctx = ctxOf(c)
    const me = ctx.user!.id
    const input = c.req.valid('json')
    if (input.recipientId === me) {
      throw new HttpError(400, 'VALIDATION_FAILED', 'Invalid input', [{ path: 'recipientId', message: 'You cannot invite yourself' }])
    }
    await socialLimit(ctx, c.env)
    await KINDS[input.type].send(ctx, input)
    const id = crypto.randomUUID()
    await ctx.db
      .insert(invitations)
      .values({
        id,
        type: input.type,
        senderId: me,
        recipientId: input.recipientId,
        objectType: input.objectType,
        objectId: input.objectId,
        // only the kind's own fields are stored
        payload: INVITATION_PAYLOADS[input.type].parse(input.payload),
        status: 'pending',
        createdAt: new Date(),
      })
      .catch(writeError)
    return c.json((await one(ctx, id))!, 201)
  })
  // Accept = one batch: the kind's statement (the right), then the status. When the item went to its owner's Trash or is gone,
  // nothing is given: the invitation is removed and the answer is 410 NOT_AVAILABLE
  .patch('/:id', validate('param', idParam), validate('json', invitationAnswer), async (c) => {
    const ctx = ctxOf(c)
    const me = ctx.user!.id
    const { id } = c.req.valid('param')
    const answer = c.req.valid('json')
    const pendingMine = and(eq(invitations.id, id), eq(invitations.recipientId, me), eq(invitations.status, 'pending'))
    const answered = { status: answer.status, answeredAt: new Date() }
    if (answer.status === 'declined') {
      const written = await ctx.db.update(invitations).set(answered).where(pendingMine).returning({ id: invitations.id })
      if (written.length === 0) throw notFound()
      return c.json((await one(ctx, id))!)
    }
    const [found] = await ctx.db.select({ type: invitations.type, objectType: invitations.objectType }).from(invitations).where(pendingMine).limit(1)
    if (!found) throw notFound()
    const kind = KINDS[found.type as InvitationType]
    const [given, written] = (await ctx.db.batch([
      kind.accept(ctx, id, found.objectType as InvitableName),
      ctx.db.update(invitations).set(answered).where(pendingMine).returning({ id: invitations.id }),
    ])) as [unknown[], { id: string }[]]
    if (written.length === 0) throw notFound()
    if (given.length === 0) {
      await ctx.db.delete(invitations).where(eq(invitations.id, id))
      throw notAvailable()
    }
    return c.json((await one(ctx, id))!)
  })
  .delete('/:id', validate('param', idParam), async (c) => {
    const ctx = ctxOf(c)
    const gone = await ctx.db
      .delete(invitations)
      .where(and(eq(invitations.id, c.req.valid('param').id), eq(invitations.senderId, ctx.user!.id), eq(invitations.status, 'pending')))
      .returning({ id: invitations.id })
    if (gone.length === 0) throw notFound()
    return c.body(null, 204)
  })

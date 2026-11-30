import { and, desc, eq, lt } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { getDb } from '../db'
import { authEvent } from '../db/schema'
import { getConfig } from '../lib/config'
import { badRequest, notFound } from '../lib/errors'
import { requireAuth, type AuthedEnv } from '../middleware/auth'

const eventsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  before: z.coerce.number().int().positive().optional(), // createdAt (ms) of the last event shown
})

/**
 * The signed-in user's own security log. Only when SECURITY_LOG is true; otherwise it answers 404
 * like any unknown path (and nothing is ever written to the log). (The user and session themselves come from Better Auth's
 * get-session, which every page already loads; the admin rule is shared: packages/shared/src/admin.ts.)
 */
export const me = new Hono<AuthedEnv>()
  .use(async (c, next) => {
    if (!getConfig(c.env).securityLog) throw notFound()
    await next()
  })
  .use(requireAuth)
  .use(async (c, next) => {
    await next()
    c.header('Cache-Control', 'no-store')
  })
  // The account's security log, newest first (indexed: about `limit` rows read)
  .get('/events', async (c) => {
    const parsed = eventsQuery.safeParse(c.req.query())
    if (!parsed.success) throw badRequest()
    const { limit, before } = parsed.data
    const userId = c.get('user').id
    const rows = await getDb(c.env)
      .select({
        id: authEvent.id,
        type: authEvent.type,
        detail: authEvent.detail,
        ip: authEvent.ip,
        userAgent: authEvent.userAgent,
        createdAt: authEvent.createdAt,
      })
      .from(authEvent)
      .where(and(eq(authEvent.userId, userId), before ? lt(authEvent.createdAt, new Date(before)) : undefined))
      .orderBy(desc(authEvent.createdAt))
      .limit(limit + 1)
    const page = rows.slice(0, limit)
    return c.json({
      items: page.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
      nextBefore: rows.length > limit ? page[page.length - 1]!.createdAt.getTime() : null,
    })
  })

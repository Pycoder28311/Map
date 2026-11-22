import { and, desc, eq, lt } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { isActiveAdmin } from '../auth/admin'
import { getDb } from '../db'
import { authEvent } from '../db/schema'
import { badRequest } from '../lib/errors'
import { requireAuth, type AuthedEnv } from '../middleware/auth'

const eventsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  before: z.coerce.number().int().positive().optional(), // createdAt (ms) of the last event shown
})

/** The signed-in user's own data. Never returns tokens, password hashes or session internals */
export const me = new Hono<AuthedEnv>()
  .use(requireAuth)
  .use(async (c, next) => {
    await next()
    c.header('Cache-Control', 'no-store')
  })
  .get('/', (c) => {
    const u = c.get('user')
    return c.json({
      user: {
        id: u.id,
        name: u.name,
        email: u.email,
        image: u.image ?? null,
        emailVerified: u.emailVerified,
        role: u.role ?? 'user',
        createdAt: new Date(u.createdAt).toISOString(),
      },
      // true only when this session may use admin tools (passkey sign-in < 12 h ago; auth/admin.ts).
      // Display only: every admin route checks it again on the server
      adminActive: isActiveAdmin(u, c.get('session')),
      // this session was created by a passkey sign-in (no password needed to change passkeys)
      passkeySession: c.get('session').strongAuth === true,
    })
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

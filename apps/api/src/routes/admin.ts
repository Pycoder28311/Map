import { and, desc, eq, lt } from 'drizzle-orm'
import { Hono, type Context, type MiddlewareHandler } from 'hono'
import { z } from 'zod'
import { logAdminAction } from '../auth/audit'
import { getDb } from '../db'
import { adminAudit, user } from '../db/schema'
import { crudRoutes, type AnyResource } from '../lib/crud'
import { badRequest } from '../lib/errors'
import { requireAdmin, type AppEnv } from '../middleware/auth'
import { adminResources } from '../resources/admin'

const auditQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  before: z.coerce.number().int().positive().optional(), // createdAt (ms) of the last entry shown
  target: z.string().min(1).max(100).optional(),
  targetId: z.string().min(1).max(200).optional(),
})

const WRITE_ACTIONS: Record<string, string> = { POST: 'create', PUT: 'update', PATCH: 'update', DELETE: 'remove' }

/**
 * Every successful write under /api/admin goes to the admin audit log (in the background, after the
 * response): who, what, which row, the fields sent (secrets hidden), from which IP.
 */
const auditWrites: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next()
  const action = WRITE_ACTIONS[c.req.method]
  const actor = c.get('user')
  if (!action || !actor || c.res.status >= 300) return
  // /api/admin/<target>/<id>/…
  const [target = 'admin', pathId] = c.req.path.replace(/^\/api\/admin\/?/, '').split('/')
  // the body was already read (and validated) by the route: this returns that same copy
  const body: unknown = await c.req.json().catch(() => null)
  let targetId = pathId ?? null
  if (!targetId && c.res.headers.get('content-type')?.includes('application/json')) {
    const out: unknown = await c.res.clone().json().catch(() => null)
    if (out && typeof out === 'object' && 'id' in out && typeof out.id === 'string') targetId = out.id
  }
  const work = logAdminAction(getDb(c.env), {
    actorId: actor.id,
    action,
    target,
    targetId,
    changes: body,
    ip: c.req.header('cf-connecting-ip') ?? null,
  })
  waitUntil(c, work)
}

function waitUntil(c: Context<AppEnv>, p: Promise<unknown>) {
  try {
    c.executionCtx.waitUntil(p)
  } catch {
    void p // no execution context (app.request in tests): it still runs
  }
}

const RESOURCE_NAME = /^[a-z0-9-]+$/

/**
 * Everything under /api/admin. requireAdmin runs ONCE here, for every route: signed in (401), an
 * active admin (403: role read fresh from D1, not banned, passkey sign-in < 12 h ago).
 * Admin tables (resources/admin.ts) are mounted at /api/admin/<name>.
 */
export function adminRoutes(resources: readonly AnyResource[] = adminResources) {
  const app = new Hono<AppEnv>()
    .use(requireAdmin as unknown as MiddlewareHandler<AppEnv>)
    .use(async (c, next) => {
      await next()
      c.header('Cache-Control', 'no-store')
    })
    .use(auditWrites)
    // The audit log, newest first (indexed: about `limit` rows read, plus each entry's admin)
    .get('/audit-log', async (c) => {
      const parsed = auditQuery.safeParse(c.req.query())
      if (!parsed.success) throw badRequest()
      const { limit, before, target, targetId } = parsed.data
      const rows = await getDb(c.env)
        .select({
          id: adminAudit.id,
          action: adminAudit.action,
          target: adminAudit.target,
          targetId: adminAudit.targetId,
          changes: adminAudit.changes,
          ip: adminAudit.ip,
          createdAt: adminAudit.createdAt,
          actorId: adminAudit.actorId,
          actorEmail: user.email,
        })
        .from(adminAudit)
        .leftJoin(user, eq(user.id, adminAudit.actorId))
        .where(
          and(
            target ? eq(adminAudit.target, target) : undefined,
            targetId ? eq(adminAudit.targetId, targetId) : undefined,
            before ? lt(adminAudit.createdAt, new Date(before)) : undefined,
          ),
        )
        .orderBy(desc(adminAudit.createdAt))
        .limit(limit + 1)
      const page = rows.slice(0, limit)
      return c.json({
        items: page.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
        nextBefore: rows.length > limit ? page[page.length - 1]!.createdAt.getTime() : null,
      })
    })

  for (const res of resources) {
    if (res.access !== 'admin') throw new Error(`adminRoutes: "${res.name}" must use access: 'admin'`)
    if (!RESOURCE_NAME.test(res.name) || res.name === 'audit-log') throw new Error(`adminRoutes: "${res.name}" is not a valid admin path`)
    app.route(`/${res.name}`, crudRoutes(res))
  }
  return app
}

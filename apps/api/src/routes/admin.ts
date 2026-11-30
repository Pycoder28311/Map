import { Hono, type MiddlewareHandler } from 'hono'
import { crudRoutes, type AnyResource } from '../lib/crud'
import { requireAdmin, type AppEnv } from '../middleware/auth'
import { adminResources } from '../resources/admin'

const RESOURCE_NAME = /^[a-z0-9-]+$/

/**
 * Everything under /api/admin. requireAdmin runs ONCE here, before every route (also before unknown
 * paths): non-admins get 404 as if nothing were here; an admin without a recent passkey sign-in
 * gets 403 ADMIN_REAUTH_REQUIRED. The ADMIN rate limit (middleware/rate-limit.ts) applies too.
 * Admin tables (resources/admin.ts) are mounted at /api/admin/<name>. Answers are never cached.
 */
export function adminRoutes(resources: readonly AnyResource[] = adminResources) {
  const app = new Hono<AppEnv>()
    .use(requireAdmin as unknown as MiddlewareHandler<AppEnv>)
    .use(async (c, next) => {
      await next()
      c.header('Cache-Control', 'no-store')
    })

  for (const res of resources) {
    if (res.access !== 'admin') throw new Error(`adminRoutes: "${res.name}" must use access: 'admin'`)
    if (!RESOURCE_NAME.test(res.name)) throw new Error(`adminRoutes: "${res.name}" is not a valid admin path`)
    app.route(`/${res.name}`, crudRoutes(res))
  }
  return app
}

import { lt } from 'drizzle-orm'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import { secureHeaders } from 'hono/secure-headers'
import type { JSONParsed } from 'hono/utils/types'
import { getAuth } from './auth'
import { isDisabledAuthPath } from './auth/options'
import type { Bindings } from './bindings'
import { getDb } from './db'
import { adminAudit, authEvent } from './db/schema'
import { getConfig } from './lib/config'
import { servePage } from './lib/serve-page'
import { errorBody, HttpError } from './lib/errors'
import type { AppEnv } from './middleware/auth'
import { csrfProtection } from './middleware/csrf'
import { checkEnv } from './middleware/env'
import { rateLimit } from './middleware/rate-limit'
import { crudRoutes, type OpsOf, type OutOf } from './lib/crud'
import { demoAnnouncements, demoNotes, demoProjects, demoTags } from './resources/demo'
import { adminRoutes } from './routes/admin'
import { me } from './routes/me'

// Every API route lives under /api. The pages (/, /auth/…, any other path except the built files)
// are served by servePage(): the React build's index.html with the public config written into it
const app = new Hono<AppEnv>().basePath('/api')

// Order matters: config check → headers → CSRF → rate limits → routes
app.use(checkEnv)
app.use(secureHeaders())
app.use(csrfProtection)
app.use(rateLimit)

// Better Auth endpoints this site doesn't use answer 404 here, the same as any unknown path, before
// Better Auth reads anything. auth/options.ts keeps the lists (also given to Better Auth's own
// disabledPaths); this check also covers the paths with a variable part, which disabledPaths can't
const notFound = () => Response.json(errorBody('NOT_FOUND', 'Not found.'), { status: 404 })
app.use('/auth/*', async (c, next) => {
  if (isDisabledAuthPath(getConfig(c.env), c.req.path.slice('/api/auth'.length))) return notFound()
  await next()
})

// Every Better Auth body is tiny (an email, a password, a name): anything bigger is refused before
// Better Auth reads it. Without this, update-user accepted megabytes and stored them in D1
const AUTH_MAX_BODY_BYTES = 10_000
app.use(
  '/auth/*',
  bodyLimit({
    maxSize: AUTH_MAX_BODY_BYTES,
    onError: (c) => c.json(errorBody('PAYLOAD_TOO_LARGE', 'The request is too large.'), 413),
  }),
)

// Better Auth: sign-up, sign-in, sessions, passwords, Google, email codes, admin (GET/POST /api/auth/*)
app.on(['GET', 'POST'], '/auth/*', (c) => getAuth(c.env).handler(c.req.raw))

app.onError((err, c) => {
  if (err instanceof HttpError) return err.getResponse()
  // Hono's own errors (e.g. malformed JSON): same { code, message } shape as every other error
  if (err instanceof HTTPException) {
    if (err.res) return err.getResponse() // a ready-made response attached to the error: keep it
    const status = err.status
    return c.json(errorBody(status === 400 ? 'BAD_REQUEST' : 'REQUEST_FAILED', err.message || 'Invalid request'), status)
  }
  console.error(err)
  return c.json(errorBody('INTERNAL_ERROR', 'Something went wrong. Please try again.'), 500)
})
app.notFound(() => notFound())

// Chained so the route types are kept in AppType for the typed client in apps/web
const routes = app
  .route('/me', me)
  // CRUD tables (docs/crud.md). Demo feature: docs/crud-frontend-plan.md §8
  .route('/demo-projects', crudRoutes(demoProjects))
  .route('/demo-notes', crudRoutes(demoNotes))
  .route('/demo-tags', crudRoutes(demoTags))
  // Admin only (active admin: passkey sign-in < 12 h ago), see routes/admin.ts
  .route('/admin', adminRoutes())

export type AppType = typeof routes

/** Every CRUD table by name (public ones above, admin ones in resources/admin.ts) */
type CrudTables = {
  'demo-projects': typeof demoProjects
  'demo-notes': typeof demoNotes
  'demo-tags': typeof demoTags
  'demo-announcements': typeof demoAnnouncements
}

/** Rows as the API sends them (JSON: dates as strings). apps/web reads its row types from here */
export type CrudRows = { [K in keyof CrudTables]: JSONParsed<OutOf<CrudTables[K]>> }

/** Each table's operations ('list' | 'get' | …): apps/web's crudClient gives hooks only for these */
export type CrudOperations = { [K in keyof CrudTables]: OpsOf<CrudTables[K]> }

const SECURITY_LOG_DAYS = 90
const ADMIN_AUDIT_DAYS = 365
const DAY_MS = 24 * 60 * 60 * 1000

const isApi = (pathname: string) => pathname === '/api' || pathname.startsWith('/api/')

export default {
  // /api/* → the Hono app; the rest → the page (wrangler.jsonc run_worker_first keeps the built
  // JS / CSS / images away from the Worker: they're served directly)
  fetch: (request: Request, env: Bindings, ctx: ExecutionContext) =>
    isApi(new URL(request.url).pathname) ? app.fetch(request, env, ctx) : servePage(request, env),
  // Daily (wrangler.jsonc "triggers"): drop security-log rows older than 90 days and admin audit
  // rows older than 1 year (indexed deletes)
  async scheduled(_controller: ScheduledController, env: Bindings) {
    const db = getDb(env)
    await db.delete(authEvent).where(lt(authEvent.createdAt, new Date(Date.now() - SECURITY_LOG_DAYS * DAY_MS)))
    await db.delete(adminAudit).where(lt(adminAudit.createdAt, new Date(Date.now() - ADMIN_AUDIT_DAYS * DAY_MS)))
  },
} satisfies ExportedHandler<Bindings>

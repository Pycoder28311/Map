import { site } from '@backendformat/shared'
import { and, eq, lt, notExists, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import { HTTPException } from 'hono/http-exception'
import { secureHeaders } from 'hono/secure-headers'
import type { JSONParsed } from 'hono/utils/types'
import { getAuth } from './auth'
import { isDisabledAuthPath } from './auth/options'
import type { Bindings } from './bindings'
import { getDb } from './db'
import { authEvent, session, user } from './db/schema'
import { getConfig } from './lib/config'
import { logRefusal } from './lib/refusals'
import { servePage } from './lib/serve-page'
import { errorBody, HttpError } from './lib/errors'
import type { AppEnv } from './middleware/auth'
import { csrfProtection } from './middleware/csrf'
import { checkEnv } from './middleware/env'
import { rateLimit } from './middleware/rate-limit'
import type { OpsOf, OutOf } from './lib/crud'
import { adminRoutes } from './routes/admin'
import { fileRoutes } from './routes/files'
import type { files } from './resources/files'
import { me } from './routes/me'

// Every API route lives under /api. The pages (/, /auth/…, any other path except the built files)
// are served by servePage(): the React build's index.html with the public config written into it
const app = new Hono<AppEnv>().basePath('/api')

// Order matters: config check → headers → CORS (WEB_ORIGINS only) → CSRF → rate limits → routes
app.use(checkEnv)
app.use(secureHeaders())
// WEB_ORIGINS (off by default): other origins may call the API — a native app, local development. The
// site itself is same-origin and needs no CORS. Before CSRF, so a refusal can still be read by them
app.use(async (c, next) => {
  const { webOrigins, bearerTokens } = getConfig(c.env)
  if (webOrigins.length === 0) return next()
  return cors({
    origin: (origin) => (webOrigins.includes(origin) ? origin : null),
    credentials: true,
    allowHeaders: ['Content-Type', 'Authorization', 'x-captcha-response'],
    allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    exposeHeaders: bearerTokens ? ['set-auth-token'] : [],
    maxAge: 600, // browsers reuse the OPTIONS answer for 10 minutes
  })(c, next)
})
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

// Better Auth: sign-up, sign-in, sessions, passwords, Google, passkeys (GET/POST /api/auth/*)
app.on(['GET', 'POST'], '/auth/*', async (c) => {
  const res = await getAuth(c.env).handler(c.req.raw)
  // the attack trail (lib/refusals.ts): wrong passwords, failed Turnstile or passkey, per-email limit
  if (res.status === 401 || res.status === 403 || res.status === 429) {
    logRefusal(c.req.raw, res.status === 429 ? 'rate_limited' : 'auth_refused', res.status)
  }
  return res
})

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
  // Uploads (R2): off until the FILES bucket is bound (routes/files.ts)
  .route('/files', fileRoutes())
  // CRUD tables (docs/crud.md), one line each: .route('/notes', crudRoutes(notes))
  // Admin only (active admin: passkey sign-in < 12 h ago), see routes/admin.ts
  .route('/admin', adminRoutes())

export type AppType = typeof routes

/**
 * Every CRUD table by name (public ones above, admin ones in resources/admin.ts), e.g.
 *   notes: typeof notes
 * apps/web's registry (src/lib/resources.ts) reads row types and operations from here.
 */
type CrudTables = {
  files: typeof files
}

/** Rows as the API sends them (JSON: dates as strings). apps/web reads its row types from here */
export type CrudRows = { [K in keyof CrudTables]: JSONParsed<OutOf<CrudTables[K]>> }

/** Each table's operations ('list' | 'get' | …): apps/web's crudClient gives hooks only for these */
export type CrudOperations = { [K in keyof CrudTables]: OpsOf<CrudTables[K]> }

const SECURITY_LOG_DAYS = site.securityLog.keepDays
const DAY_MS = 24 * 60 * 60 * 1000

const isApi = (pathname: string) => pathname === '/api' || pathname.startsWith('/api/')

export default {
  // /api/* → the Hono app; the rest → the page (wrangler.jsonc run_worker_first keeps the built
  // JS / CSS / images away from the Worker: they're served directly)
  fetch: (request: Request, env: Bindings, ctx: ExecutionContext) =>
    isApi(new URL(request.url).pathname) ? app.fetch(request, env, ctx) : servePage(request, env),
  // Daily (wrangler.jsonc "triggers"): drop security-log rows older than site.securityLog.keepDays
  // (SECURITY_LOG, indexed delete) and accounts whose confirmation link was never opened (EMAIL_VERIFICATION)
  async scheduled(_controller: ScheduledController, env: Bindings) {
    const config = getConfig(env)
    const db = getDb(env)
    if (config.securityLog) {
      await db.delete(authEvent).where(lt(authEvent.createdAt, new Date(Date.now() - SECURITY_LOG_DAYS * DAY_MS)))
    }
    // EMAIL_VERIFICATION: accounts whose link was never opened (sign-ups by bots, typos). Only accounts
    // that never had a session: one made before the switch was turned on and ever used is never deleted.
    // Reads every row of the user table once a day (no index for it: an index would cost a write
    // on every sign-up instead). Their passwords and links go with them (foreign keys: cascade)
    const days = site.account.deleteUnverifiedAfterDays
    if (config.emailVerification && days > 0) {
      await db
        .delete(user)
        .where(
          and(
            eq(user.emailVerified, false),
            lt(user.createdAt, new Date(Date.now() - days * DAY_MS)),
            notExists(db.select({ one: sql`1` }).from(session).where(eq(session.userId, user.id))),
          ),
        )
    }
  },
} satisfies ExportedHandler<Bindings>

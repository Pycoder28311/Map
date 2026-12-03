import { site } from '@backendformat/shared'
import { FILE_VERSION_HEADER, setRichTextImageBase } from '@map/shared'
import { and, eq, lt, notExists, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import { HTTPException } from 'hono/http-exception'
import type { JSONParsed } from 'hono/utils/types'
import { secureHeaders } from 'hono/secure-headers'
import { getAuth } from './auth'
import { isDisabledAuthPath } from './auth/options'
import type { Bindings } from './bindings'
import { getDb } from './db'
import { authEvent, session, user } from './db/schema'
import { getConfig } from './lib/config'
import { crudRoutes, type OpsOf, type OutOf } from './lib/crud'
import { codeForStatus, errorBody, HttpError } from './lib/errors'
import { publicConfig } from './lib/public-config'
import { logRefusal } from './lib/refusals'
import { servePage } from './lib/serve-page'
import { legacyIdRoutes } from './routes/legacy-ids'
import { mapFileRoutes } from './routes/map-files'
import { me } from './routes/me'
import type { AppEnv } from './middleware/auth'
import { csrfProtection } from './middleware/csrf'
import { checkEnv } from './middleware/env'
import { maintenance } from './middleware/maintenance'
import { rateLimit } from './middleware/rate-limit'
import { articles } from './resources/articles'
import { folders } from './resources/folders'
import { layouts } from './resources/layouts'
import { maps } from './resources/maps'
import { notes } from './resources/notes'
import { projects } from './resources/projects'

// Every API route lives under /api. The pages (any other path except the built files) are served by
// servePage(): the React build's index.html with the public config written into it. /images/* is Map's
// local-development image route (below)
const app = new Hono<AppEnv>().basePath('/api')

// Order matters: config check → headers → CORS (WEB_ORIGINS only) → CSRF → rate limits → maintenance (Map) → routes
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
    // Map: PUT saves a map's file, whose version the answer carries (docs/plans/38)
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    exposeHeaders: [...(bearerTokens ? ['set-auth-token'] : []), FILE_VERSION_HEADER],
    maxAge: 600, // browsers reuse the OPTIONS answer for 10 minutes
  })(c, next)
})
app.use(csrfProtection)
app.use(rateLimit)
app.use(maintenance)

// Map: rich text keeps <img> only for images this app stored. The shared sanitizer is told where they are; the value
// comes from IMAGES_URL, the same for every request of a deploy (docs/plans/50 replaces it with the files address)
app.use(async (c, next) => {
  const { imagesFolder } = getConfig(c.env)
  setRichTextImageBase(`${c.env.IMAGES_URL}/${imagesFolder ? `${imagesFolder}/` : ''}img/`)
  await next()
})

// Better Auth endpoints this site doesn't use answer 404 here, the same as any unknown path, before
// Better Auth reads anything. auth/options.ts keeps the lists (also given to Better Auth's own
// disabledPaths); this check also covers the paths with a variable part, which disabledPaths can't
app.use('/auth/*', async (c, next) => {
  if (isDisabledAuthPath(getConfig(c.env), c.req.path.slice('/api/auth'.length))) {
    return c.json(errorBody('NOT_FOUND', 'Route not found'), 404)
  }
  await next()
})

// Every Better Auth body is tiny (an email, a password, a name, an image's address): anything bigger is refused
// before Better Auth reads it
const AUTH_MAX_BODY_BYTES = 10_000
app.use(
  '/auth/*',
  bodyLimit({
    maxSize: AUTH_MAX_BODY_BYTES,
    onError: (c) => c.json(errorBody('PAYLOAD_TOO_LARGE', 'The request is too large.'), 413),
  }),
)

// Better Auth: sign-up, sign-in, sessions, passwords, Google, passkeys, sign-in codes (GET/POST /api/auth/*)
app.on(['GET', 'POST'], '/auth/*', async (c) => {
  const res = await getAuth(c.env).handler(c.req.raw)
  // the attack trail (lib/refusals.ts): wrong passwords, refused codes, rate limits
  if (res.status === 401 || res.status === 403 || res.status === 429) {
    logRefusal(c.req.raw, res.status === 429 ? 'rate_limited' : 'auth_refused', res.status)
  }
  return res
})

// What the website may know about the server's settings, for the desktop app (the website gets the same JSON written
// into its page by servePage). Public by design: lib/public-config.ts is the one place that decides what is in it
app.get('/public-config', (c) => c.json(publicConfig(getConfig(c.env)), 200, { 'Cache-Control': 'public, max-age=300' }))

app.onError((err, c) => {
  if (err instanceof HttpError) return err.getResponse()
  // Hono's own errors (e.g. malformed JSON): same { code, message } shape as every other error
  if (err instanceof HTTPException) {
    if (err.res) return err.getResponse() // a ready-made response attached to the error: keep it
    return c.json(errorBody(codeForStatus(err.status), err.message || 'Request failed'), err.status)
  }
  console.error(err)
  return c.json(errorBody('INTERNAL', 'Something went wrong. Please try again.'), 500)
})
app.notFound((c) => c.json(errorBody('NOT_FOUND', 'Route not found'), 404))

// Chained so the route types are kept in AppType (instructions/adding-a-resource.md)
const routes = app
  // The signed-in user's security log: GET /api/me/events (404 while SECURITY_LOG is off)
  .route('/me', me)
  // Map's objects (docs/plans/49, docs/crud.md): GET / · GET /:id · POST / · PATCH /:id · DELETE /:id, only their `operations`.
  // A map's board file first: its routes are under /api/maps/:id/… (routes/map-files.ts)
  .route('/maps', mapFileRoutes)
  .route('/projects', crudRoutes(projects))
  .route('/notes', crudRoutes(notes))
  .route('/folders', crudRoutes(folders))
  .route('/articles', crudRoutes(articles))
  .route('/maps', crudRoutes(maps))
  .route('/layouts', crudRoutes(layouts))
  // Old number ids → new ones, for 60 days after the move to database v2 (docs/plans/49 P4)
  .route('/legacy-ids', legacyIdRoutes)
  // Sharing, messages, comments, people, follows, invitations, Explore and images come back with docs/plans/50 (their old code is
  // in parked/ until then)

export type AppType = typeof routes

/** Every CRUD table by name: apps/web reads row types and operations from here (docs/plans/51) */
type CrudTables = {
  projects: typeof projects
  notes: typeof notes
  folders: typeof folders
  articles: typeof articles
  maps: typeof maps
  layouts: typeof layouts
}

/** Rows as the API sends them (JSON: dates as strings) */
export type CrudRows = { [K in keyof CrudTables]: JSONParsed<OutOf<CrudTables[K]>> }

/** Each table's operations ('list' | 'get' | …) */
export type CrudOperations = { [K in keyof CrudTables]: OpsOf<CrudTables[K]> }

/**
 * Map: serves R2 images through the Worker for LOCAL development only (production uses the IMAGES_URL domain).
 * The bucket is shared with other apps, so only keys inside this app's IMAGES_FOLDER are served.
 */
const devImages = new Hono<AppEnv>()
devImages.use(checkEnv)
devImages.get('/images/*', async (c) => {
  const { isDev, imagesFolder } = getConfig(c.env)
  const key = c.req.path.slice('/images/'.length)
  const allowed = isDev && (!imagesFolder || key.startsWith(`${imagesFolder}/`))
  const object = allowed ? await c.env.BUCKET.get(key) : null
  if (!object) return c.json(errorBody('NOT_FOUND', 'Image not found'), 404)
  return new Response(object.body, {
    headers: { 'Content-Type': object.httpMetadata?.contentType ?? 'application/octet-stream' },
  })
})

const SECURITY_LOG_DAYS = site.securityLog.keepDays
const DAY_MS = 24 * 60 * 60 * 1000

const isApi = (pathname: string) => pathname === '/api' || pathname.startsWith('/api/')

export default {
  // /api/* → the Hono app; /images/* → the local image route; the rest → the page (wrangler.jsonc run_worker_first
  // keeps the built JS / CSS / images away from the Worker: they're served directly)
  fetch: (request: Request, env: Bindings, ctx: ExecutionContext) => {
    const { pathname } = new URL(request.url)
    if (isApi(pathname)) return app.fetch(request, env, ctx)
    if (pathname.startsWith('/images/')) return devImages.fetch(request, env, ctx)
    return servePage(request, env)
  },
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

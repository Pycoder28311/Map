import { DATA, FILE_VERSION_HEADER, setRichTextImageBase, TABLE_NAMES, type TableName } from '@map/shared'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import { HTTPException } from 'hono/http-exception'
import { secureHeaders } from 'hono/secure-headers'
import { createAuth } from './auth'
import type { Bindings } from './bindings'
import * as schema from './db/schema'
import { getConfig } from './lib/config'
import { crudRoutes } from './lib/crud'
import { codeForStatus, errorBody, HttpError } from './lib/errors'
import { ownedRepo, type RepoOverrides } from './lib/ownedRepo'
import { publicConfig } from './lib/public-config'
import { logRefusal } from './lib/refusals'
import { servePage } from './lib/serve-page'
import type { AppEnv } from './middleware/auth'
import { csrfProtection } from './middleware/csrf'
import { checkEnv } from './middleware/env'
import { maintenance } from './middleware/maintenance'
import { rateLimit } from './middleware/rate-limit'
import commentsRoutes from './resources/comments/comments.routes'
import exploreRoutes from './resources/explore/explore.routes'
import followsRoutes from './resources/follows/follows.routes'
import { imagesBase } from './resources/images/images.repo'
import imagesRoutes from './resources/images/images.routes'
import invitationsRoutes from './resources/invitations/invitations.routes'
import { mapsOverrides } from './resources/maps/maps.repo'
import mapsFileRoutes from './resources/maps/maps.routes'
import messagesRoutes, { messageRepliesRoutes } from './resources/messages/messages.routes'
import rightsRoutes from './resources/rights/rights.routes'
import sharedRoutes from './resources/shared/shared.routes'
import usersRoutes from './resources/users/users.routes'

// Every API route lives under /api. The pages (any other path except the built files) are served by
// servePage(): the React build's index.html with the public config written into it. /images/* is Map's
// local-development image route (below)
const app = new Hono<AppEnv>().basePath('/api')

// Order matters: config check → headers → CORS → CSRF → rate limits → maintenance → routes
app.use(checkEnv)
app.use(secureHeaders())

// Map: the desktop app (Tauri) and local development call the API from other origins (WEB_ORIGINS). The website
// itself is same-origin and needs no CORS. Before CSRF, so a blocked answer can still be read by the browser
app.use(
  cors({
    origin: (origin, c) => (getConfig(c.env).webOrigins.includes(origin) ? origin : null),
    credentials: true,
    allowHeaders: ['Content-Type', 'Authorization'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    // bearer plugin: lets the desktop app read its session token; a map file's version (docs/plans/38)
    exposeHeaders: ['set-auth-token', FILE_VERSION_HEADER],
    maxAge: 600, // browsers reuse the OPTIONS answer for 10 minutes
  }),
)
app.use(csrfProtection)
app.use(rateLimit)
app.use(maintenance)

// Map: rich text keeps <img> only for images this app stored. The shared sanitizer is told where they are; the value
// comes from IMAGES_URL, the same for every request of a deploy (docs/plans/50 replaces it with the files address)
app.use(async (c, next) => {
  setRichTextImageBase(imagesBase(c.env))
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

// Better Auth: sign-up, sign-in, sessions, passwords, Google, sign-in codes (GET/POST /api/auth/*)
app.on(['GET', 'POST'], '/auth/*', async (c) => {
  const res = await createAuth(c.env).handler(c.req.raw)
  // the attack trail (lib/refusals.ts): wrong passwords, refused codes, rate limits
  if (res.status === 401 || res.status === 403 || res.status === 429) {
    logRefusal(c.req.raw, res.status === 429 ? 'rate_limited' : 'auth_refused', res.status)
  }
  return res
})

// What the website may know about the server's settings, for the desktop app (the website gets the same JSON written
// into its page by servePage). Public by design: lib/public-config.ts is the one place that decides what is in it
app.get('/public-config', (c) => c.json(publicConfig(getConfig(c.env)), 200, { 'Cache-Control': 'public, max-age=300' }))

// A map's board file (docs/plans/38): before the generic /api/maps routes
app.route('/maps', mapsFileRoutes)

// What a table of the data config does its own way (lib/ownedRepo.ts RepoOverrides)
const OVERRIDES: Partial<Record<TableName, RepoOverrides>> = { maps: mapsOverrides }

// Every table of the data config, at /api/<its path> (e.g. /api/folders): GET / · GET /:id · POST / · PATCH /:id · DELETE /:id
// (instructions/data-config.md). A table with something of its own passes overrides to ownedRepo, or adds routes to its router
for (const name of TABLE_NAMES) {
  const table = DATA[name]
  app.route(
    `/${table.path}`,
    crudRoutes({ access: table.access, create: table.input, update: table.update, filter: table.filter, repo: ownedRepo(schema[name], table, OVERRIDES[name]) }),
  )
}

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

// Chained so the route types are kept in AppType (routes that are not plain CRUD: instructions/adding-a-resource.md)
const routes = app
  .route('/images', imagesRoutes)
  // Sharing and an article's messages (docs/plans/34)
  .route('/messages', messagesRoutes)
  // Replies under a message, and comments below an article (docs/plans/37)
  .route('/message-replies', messageRepliesRoutes)
  .route('/comments', commentsRoutes)
  .route('/object-rights', rightsRoutes)
  .route('/shared', sharedRoutes)
  .route('/users', usersRoutes)
  // Following people, and invitations to collaborate (docs/plans/40)
  .route('/follows', followsRoutes)
  .route('/invitations', invitationsRoutes)
  // Everyone's public objects (docs/plans/41)
  .route('/explore', exploreRoutes)

export type AppType = typeof routes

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
} satisfies ExportedHandler<Bindings>

import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { HTTPException } from 'hono/http-exception'
import { setRichTextImageBase } from '@map/shared'
import { createAuth } from './auth'
import { getConfig } from './lib/config'
import { codeForStatus, errorBody, HttpError } from './lib/errors'
import type { AppEnv } from './middleware/auth'
import { csrfProtection } from './middleware/csrf'
import { checkEnv } from './middleware/env'
import { rateLimit } from './middleware/rate-limit'
import imagesRoutes from './resources/images/images.routes'
import mapsFileRoutes from './resources/maps/maps.routes'
import { mapsOverrides } from './resources/maps/maps.repo'
import commentsRoutes from './resources/comments/comments.routes'
import messagesRoutes, { messageRepliesRoutes } from './resources/messages/messages.routes'
import exploreRoutes from './resources/explore/explore.routes'
import followsRoutes from './resources/follows/follows.routes'
import invitationsRoutes from './resources/invitations/invitations.routes'
import rightsRoutes from './resources/rights/rights.routes'
import sharedRoutes from './resources/shared/shared.routes'
import usersRoutes from './resources/users/users.routes'
import likesRoutes from './resources/likes/likes.routes'
import objectsRoutes from './resources/objects/objects.routes'
import usageRoutes from './resources/usage/usage.routes'
import { imagesBase } from './resources/images/images.repo'
import { DATA, FILE_VERSION_HEADER, TABLE_NAMES, type TableName } from '@map/shared'
import * as schema from './db/schema'
import { crudRoutes } from './lib/crud'
import { ownedRepo, type RepoOverrides } from './lib/ownedRepo'

// Only /api/* and /images/* reach this code (wrangler.jsonc run_worker_first);
// every other path is the website from app/dist
const app = new Hono<AppEnv>()

// Fails loudly (500 SERVER_MISCONFIGURED) when variables or bindings are missing
app.use('*', checkEnv)

// Rich text (notes) keeps <img> only for images this app stored: tell the shared sanitizer where they are
app.use('*', async (c, next) => {
  setRichTextImageBase(imagesBase(c.env))
  await next()
})

app.use(
  '/api/*',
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

// After CORS, so blocked answers can still be read by the browser
app.use('/api/*', csrfProtection)
app.use('/api/*', rateLimit)

app.on(['GET', 'POST'], '/api/auth/*', (c) => createAuth(c.env).handler(c.req.raw))

// A map's board file (docs/plans/38): before the generic /api/maps routes
app.route('/api/maps', mapsFileRoutes)

// What a table of the data config does its own way (lib/ownedRepo.ts RepoOverrides)
const OVERRIDES: Partial<Record<TableName, RepoOverrides>> = { maps: mapsOverrides }

// Every table of the data config, at /api/<its path> (e.g. /api/folders): GET / · GET /:id · POST / · PATCH /:id · DELETE /:id
// (instructions/data-config.md). A table with something of its own passes overrides to ownedRepo, or adds routes to its router
for (const name of TABLE_NAMES) {
  const table = DATA[name]
  app.route(
    `/api/${table.path}`,
    crudRoutes({ access: table.access, create: table.input, update: table.update, filter: table.filter, repo: ownedRepo(schema[name], table, OVERRIDES[name]) }),
  )
}

// Routes that are not plain CRUD (see instructions/adding-a-resource.md)
const routes = app
  .route('/api/images', imagesRoutes)
  // Sharing and an article's messages (docs/plans/34)
  .route('/api/messages', messagesRoutes)
  // Replies under a message, and comments below an article (docs/plans/37)
  .route('/api/message-replies', messageRepliesRoutes)
  .route('/api/comments', commentsRoutes)
  .route('/api/object-rights', rightsRoutes)
  .route('/api/shared', sharedRoutes)
  .route('/api/users', usersRoutes)
  // Following people, and invitations to collaborate (docs/plans/40)
  .route('/api/follows', followsRoutes)
  .route('/api/invitations', invitationsRoutes)
  // Everyone's public objects (docs/plans/41)
  .route('/api/explore', exploreRoutes)
  // The profile page (docs/plans/42): likes, the cards of saved objects, and what I use of my plan
  .route('/api/likes', likesRoutes)
  .route('/api/objects', objectsRoutes)
  .route('/api/usage', usageRoutes)

// Serves R2 files through the Worker for LOCAL development only (production uses the IMAGES_URL domain).
// The bucket is shared with other apps, so only keys inside this app's IMAGES_FOLDER are served.
app.get('/images/*', async (c) => {
  const { isDev, imagesFolder } = getConfig(c.env)
  const key = c.req.path.slice('/images/'.length)
  const allowed = isDev && (!imagesFolder || key.startsWith(`${imagesFolder}/`))
  const object = allowed ? await c.env.BUCKET.get(key) : null
  if (!object) return c.json(errorBody('NOT_FOUND', 'Image not found'), 404)
  return new Response(object.body, {
    headers: { 'Content-Type': object.httpMetadata?.contentType ?? 'application/octet-stream' },
  })
})

app.notFound((c) => c.json(errorBody('NOT_FOUND', 'Route not found'), 404))

// Every error answers { code, message, details? }; unexpected ones are logged and hidden
app.onError((err, c) => {
  if (err instanceof HttpError) return c.json(errorBody(err.code, err.message, err.details), err.status)
  if (err instanceof HTTPException) {
    return c.json(errorBody(codeForStatus(err.status), err.message || 'Request failed'), err.status)
  }
  console.error(err)
  return c.json(errorBody('INTERNAL', 'Something went wrong. Please try again.'), 500)
})

export type AppType = typeof routes
export default app

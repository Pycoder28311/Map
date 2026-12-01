// TEST-ONLY app: the example resources mounted exactly like real ones would be in src/index.ts,
// behind the same global middleware (env check, headers, CSRF, rate limits) and Better Auth.
import { createExecutionContext, env } from 'cloudflare:test'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { secureHeaders } from 'hono/secure-headers'
import { getAuth } from '../../src/auth'
import { crudRoutes } from '../../src/lib/crud'
import { errorBody, HttpError } from '../../src/lib/errors'
import type { AppEnv } from '../../src/middleware/auth'
import { csrfProtection } from '../../src/middleware/csrf'
import { checkEnv } from '../../src/middleware/env'
import { rateLimit } from '../../src/middleware/rate-limit'
import { adminRoutes } from '../../src/routes/admin'
import { audit, cachedPosts, cards, categories, docs, folders, invoices, notes, notesLight, pages, posts, projects, settings, tags, tagsNoGet } from './resources'

const app = new Hono<AppEnv>().basePath('/api')
app.use(checkEnv)
app.use(secureHeaders())
app.use(csrfProtection)
app.use(rateLimit)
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
app.notFound((c) => c.json(errorBody('NOT_FOUND', 'Not found.'), 404))

export const routes = app
  .route('/projects', crudRoutes(projects))
  .route('/notes', crudRoutes(notes))
  .route('/tags', crudRoutes(tags))
  .route('/tags-no-get', crudRoutes(tagsNoGet))
  .route('/settings', crudRoutes(settings))
  .route('/invoices', crudRoutes(invoices))
  .route('/posts', crudRoutes(posts))
  .route('/categories', crudRoutes(categories))
  .route('/audit', crudRoutes(audit))
  .route('/cached-posts', crudRoutes(cachedPosts))
  .route('/folders', crudRoutes(folders))
  .route('/cards', crudRoutes(cards))
  .route('/notes-light', crudRoutes(notesLight))
  .route('/docs', crudRoutes(docs))
  .route('/pages', crudRoutes(pages))
  // the admin router exactly as src/index.ts mounts it, with the example admin table at /api/admin/audit
  .route('/admin', adminRoutes([audit]))

export type TestAppType = typeof routes

/** Runs a request through the test app with the test bindings (optionally a different env) */
export const handle = (req: Request, bindings: typeof env = env) => app.fetch(req, bindings, createExecutionContext())

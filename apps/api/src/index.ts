import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { logger } from 'hono/logger'
import { secureHeaders } from 'hono/secure-headers'
import { createAuth } from './auth'
import { loadSession } from './middleware/session'
import { files } from './routes/files'
import { notes } from './routes/notes'
import type { AppEnv } from './types'

// Every API route lives under /api. Other paths never reach this code:
// wrangler.jsonc serves them from the React build (apps/web/dist)
const app = new Hono<AppEnv>().basePath('/api')

app.use(logger())
app.use(secureHeaders())

// Better Auth: sign-up, sign-in, sign-out, session… (POST/GET /api/auth/*)
app.on(['GET', 'POST'], '/auth/*', (c) => createAuth(c.env).handler(c.req.raw))

app.use(loadSession)

app.onError((err, c) => {
  if (err instanceof HTTPException) return err.getResponse()
  console.error(err)
  return c.json({ error: 'Internal server error' }, 500)
})

// Chained so the route types are kept in AppType for the typed client in apps/web
const routes = app
  .get('/health', (c) => c.json({ ok: true }))
  .get('/me', (c) => c.json({ user: c.get('user') }))
  .route('/notes', notes)
  .route('/files', files)

app.notFound((c) => c.json({ error: 'Not found' }, 404))

export type AppType = typeof routes

export default app

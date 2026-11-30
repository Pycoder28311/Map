// Map: the read-only switch of docs/plans/54's switch-over. MAINTENANCE = "read-only" (a dashboard variable, no
// deploy needed): every change under /api answers 503 MAINTENANCE, so nothing is written while the data is copied.
// Reading still works, and so does Better Auth (signing in, signing out), so people keep their sessions.
// Off (empty or missing): this does nothing.
import { createMiddleware } from 'hono/factory'
import { getConfig } from '../lib/config'
import { errorBody } from '../lib/errors'
import type { AppEnv } from './auth'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export const maintenance = createMiddleware<AppEnv>(async (c, next) => {
  if (SAFE_METHODS.has(c.req.method) || c.req.path.startsWith('/api/auth/') || !getConfig(c.env).readOnly) return next()
  return c.json(errorBody('MAINTENANCE', 'The site is being updated. Your changes can be saved again in a few minutes.'), 503, {
    'Retry-After': '300',
  })
})

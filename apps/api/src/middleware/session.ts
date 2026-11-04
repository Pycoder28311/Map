import { createMiddleware } from 'hono/factory'
import { createAuth } from '../auth'
import type { AppEnv } from '../types'

/** Reads the Better Auth session cookie and stores the user (or null) on the context */
export const loadSession = createMiddleware<AppEnv>(async (c, next) => {
  const result = await createAuth(c.env).api.getSession({ headers: c.req.raw.headers })
  c.set('user', result?.user ?? null)
  c.set('session', result?.session ?? null)
  await next()
})

/** 401 unless signed in. Use after loadSession */
export const requireUser = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get('user')) return c.json({ error: 'Not signed in' }, 401)
  await next()
})

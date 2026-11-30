import { createMiddleware } from 'hono/factory'
import type { Bindings } from '../bindings'
import { EnvError, getEnv } from '../lib/env'
import { errorBody } from '../lib/errors'

/** First middleware: a misconfigured deploy fails clearly here instead of halfway through a request */
export const checkEnv = createMiddleware<{ Bindings: Bindings }>(async (c, next) => {
  try {
    getEnv(c.env)
  } catch (err) {
    if (!(err instanceof EnvError)) throw err
    console.error(err.message) // variable names only, never values
    return c.json(errorBody('SERVER_MISCONFIGURED', 'The server is misconfigured. Please try again later.'), 500)
  }
  await next()
})

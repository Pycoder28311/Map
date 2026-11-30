import { createMiddleware } from 'hono/factory'
import { getConfig } from '../lib/config'
import { HttpError } from '../lib/errors'
import { logRefusal } from '../lib/refusals'
import type { AppEnv } from './auth'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * Blocks requests that change data when a browser sends them from another website.
 * Browsers always attach Origin (and Sec-Fetch-Site) to cross-site POST/PATCH/DELETE, and pages
 * can't fake them. Requests without them (curl, servers) aren't browser CSRF; they still need a session.
 *
 * Map: besides the site's own origin, WEB_ORIGINS is trusted (the desktop app, local development). A trusted
 * origin is allowed even though its requests are cross-site; an untrusted one, or a cross-site request with
 * no Origin, is refused.
 */
export const csrfProtection = createMiddleware<AppEnv>(async (c, next) => {
  if (SAFE_METHODS.has(c.req.method)) return next()
  if (c.req.path.startsWith('/api/auth/callback/')) return next() // sign-in providers return here

  const config = getConfig(c.env)
  const origin = c.req.header('origin')
  const fetchSite = c.req.header('sec-fetch-site')
  const trusted = origin !== undefined && (origin === config.origin || config.webOrigins.includes(origin))
  if ((origin && !trusted) || (!origin && fetchSite === 'cross-site')) {
    logRefusal(c.req.raw, 'forbidden_origin', 403)
    throw new HttpError(403, 'FORBIDDEN_ORIGIN', 'Request blocked: untrusted origin.')
  }
  await next()
})

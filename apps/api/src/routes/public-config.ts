import { Hono } from 'hono'
import { PASSWORD_MAX, PASSWORD_MIN } from '@backendformat/shared'
import { getConfig } from '../lib/config'
import type { AppEnv } from '../middleware/auth'

/** Which sign-in options are on, so the site shows only those. No secrets here. */
export const publicConfig = new Hono<AppEnv>().get('/', (c) => {
  const config = getConfig(c.env)
  c.header('Cache-Control', 'public, max-age=60')
  return c.json({
    appName: config.appName,
    email: config.email !== null, // verification, password reset, sign-in codes
    google: config.google !== null,
    turnstileSiteKey: config.turnstile?.siteKey ?? null,
    password: { min: PASSWORD_MIN, max: PASSWORD_MAX },
  })
})

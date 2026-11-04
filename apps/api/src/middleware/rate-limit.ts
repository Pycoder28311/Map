import { createMiddleware } from 'hono/factory'
import { errorBody } from '../lib/errors'
import type { AppEnv } from './auth'

/** Actions that check a password, send an email or change credentials: AUTH_STRICT (5/min per IP) */
const STRICT_PATHS = new Set([
  '/api/auth/sign-in/email',
  '/api/auth/sign-up/email',
  '/api/auth/sign-in/email-otp',
  '/api/auth/email-otp/send-verification-otp',
  '/api/auth/email-otp/check-verification-otp',
  '/api/auth/request-password-reset',
  '/api/auth/reset-password',
  '/api/auth/send-verification-email',
  '/api/auth/change-password',
  '/api/auth/change-email',
  '/api/auth/delete-user',
])

/** Of those, the ones that name an account by email: also AUTH_EMAIL (5/min per email), against many-IP attacks */
const EMAIL_PATHS = new Set([
  '/api/auth/sign-in/email',
  '/api/auth/sign-up/email',
  '/api/auth/sign-in/email-otp',
  '/api/auth/email-otp/send-verification-otp',
  '/api/auth/request-password-reset',
  '/api/auth/send-verification-email',
])

const tooMany = () =>
  Response.json(errorBody('TOO_MANY_REQUESTS', 'Too many attempts. Please wait a minute and try again.'), {
    status: 429,
    headers: { 'Retry-After': '60' },
  })

/** The `email` field of a small JSON body, normalized; null when there is none */
async function emailOf(req: Request): Promise<string | null> {
  const length = Number(req.headers.get('content-length') ?? '0')
  if (!req.headers.get('content-type')?.includes('application/json') || length > 10_000) return null
  try {
    const body = (await req.clone().json()) as { email?: unknown }
    return typeof body.email === 'string' ? body.email.trim().toLowerCase() : null
  } catch {
    return null
  }
}

/** Everything under /api: API_GENERAL (120/min per IP), plus the strict limits above */
export const rateLimit = createMiddleware<AppEnv>(async (c, next) => {
  if (c.req.method === 'OPTIONS') return next()

  const ip = c.req.header('cf-connecting-ip') ?? 'unknown'
  const path = c.req.path
  const strict = c.req.method === 'POST' && STRICT_PATHS.has(path)

  if (!strict) {
    if (!(await c.env.API_GENERAL.limit({ key: ip })).success) return tooMany()
    return next()
  }
  if (!(await c.env.AUTH_STRICT.limit({ key: `${ip}:${path}` })).success) return tooMany()
  if (EMAIL_PATHS.has(path)) {
    const email = await emailOf(c.req.raw)
    if (email && !(await c.env.AUTH_EMAIL.limit({ key: `${email}:${path}` })).success) return tooMany()
  }
  await next()
})

import { getCookie } from 'hono/cookie'
import { createMiddleware } from 'hono/factory'
import { errorBody } from '../lib/errors'
import { logRefusal } from '../lib/refusals'
import type { AppEnv } from './auth'

/** Actions that check a password, send an email or change credentials: AUTH_STRICT (5/min per IP) */
const STRICT_PATHS = new Set([
  '/api/auth/sign-in/email',
  '/api/auth/sign-up/email',
  '/api/auth/request-password-reset',
  '/api/auth/send-verification-email',
  '/api/auth/reset-password',
  '/api/auth/change-password',
  '/api/auth/delete-user',
  '/api/auth/passkey/verify-authentication', // passkey sign-in
  '/api/auth/passkey/verify-registration', // adding a passkey (may check the password)
  '/api/auth/passkey/delete-passkey', // removing one (may check the password)
  // Map: sign-in codes by email (Better Auth's emailOTP plugin): sending one, and signing in with it
  '/api/auth/email-otp/send-verification-otp',
  '/api/auth/sign-in/email-otp',
])

/**
 * Passkey "options" requests (GET, no body). Each one stores a one-time challenge in D1, so they
 * share AUTH_STRICT (5/min per IP + action) instead of the general 120/min.
 */
const STRICT_GET_PATHS = new Set(['/api/auth/passkey/generate-authenticate-options', '/api/auth/passkey/generate-register-options'])

/** Admin routes (/api/admin/*): ADMIN (60/min per session), on top of the general limit. Limits what a stolen admin session can do */
const isAdminPath = (path: string) => path.startsWith('/api/admin/') || path === '/api/admin'

/**
 * Of those, the ones that check the password of a SIGNED-IN user: also 5/min per session, so a
 * stolen session cookie can't be used from many IPs to guess the password (with it, the attacker
 * could change the password or delete the account). Same limiter as the per-email limit (AUTH_EMAIL,
 * 5/min); the keys start with "session:", so they never share a counter with an email.
 * (No Turnstile on these actions: the session cookie itself is what the attacker must have.)
 */
const SESSION_PATHS = new Set([
  '/api/auth/change-password',
  '/api/auth/delete-user',
  '/api/auth/passkey/verify-registration',
  '/api/auth/passkey/delete-passkey',
])

/** Better Auth's session cookie: "__Secure-" prefixed on https, plain on http://localhost */
const SESSION_COOKIES = ['__Secure-better-auth.session_token', 'better-auth.session_token']

// The per-email limit (AUTH_EMAIL, 5/min per email) of sign-in, sign-up and password reset is NOT here:
// it runs inside Better Auth (auth/options.ts → hooks.before), AFTER the Turnstile check. Counted here,
// attempts without a solved Turnstile would use up the owner's counter and lock them out.

/** Bodies of the strict actions are tiny; anything bigger is refused, never skipped */
const MAX_BODY_BYTES = 10_000

const tooMany = (req: Request, limit: string) => {
  logRefusal(req, 'rate_limited', 429, { limit })
  return Response.json(errorBody('TOO_MANY_REQUESTS', 'Too many attempts. Please wait a minute and try again.'), {
    status: 429,
    headers: { 'Retry-After': '60' },
  })
}

/**
 * Checks the body of a strict action: JSON and small. The site always sends JSON, so any other format
 * (forms, multipart) or an oversized body is refused: otherwise Better Auth could read an email the
 * per-email limit can't. Returns a Response to send back, or the parsed body.
 */
async function readStrictBody(req: Request): Promise<Response | Record<string, unknown>> {
  const type = req.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()
  if (type !== 'application/json') {
    return Response.json(errorBody('UNSUPPORTED_MEDIA_TYPE', 'Send the request as JSON.'), { status: 415 })
  }
  const tooLarge = () => Response.json(errorBody('PAYLOAD_TOO_LARGE', 'The request is too large.'), { status: 413 })
  if (Number(req.headers.get('content-length') ?? '0') > MAX_BODY_BYTES) return tooLarge()
  const text = await req.clone().text() // also covers bodies sent without a Content-Length
  if (text.length > MAX_BODY_BYTES) return tooLarge()
  try {
    const body: unknown = text ? JSON.parse(text) : {}
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {}
  } catch {
    return Response.json(errorBody('BAD_REQUEST', 'Invalid JSON.'), { status: 400 })
  }
}

/**
 * The rate-limit key of a client address. IPv4 is used as it is. IPv6 is cut to its first 64 bits:
 * one home or server connection gets a whole /64 block (billions of addresses), so counting each
 * address separately would let one attacker pick a fresh counter for every attempt.
 */
export function ipKey(ip: string): string {
  if (!ip.includes(':') || ip.includes('.')) return ip // IPv4, "unknown", or IPv4 written as IPv6
  const [head = '', tail = ''] = ip.toLowerCase().split('::')
  const h = head ? head.split(':') : []
  const t = tail ? tail.split(':') : []
  const groups = [...h, ...Array<string>(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t]
  // "0db8" and "db8" are the same group: written without leading zeros, so every spelling gives one key
  return groups.slice(0, 4).map((g) => parseInt(g || '0', 16).toString(16)).join(':') + '::/64'
}

/** The token part of the session cookie ("token.signature"), if any. A changed signature is rejected by Better Auth anyway */
function sessionToken(c: Parameters<typeof getCookie>[0]) {
  return SESSION_COOKIES.map((name) => getCookie(c, name)).find(Boolean)?.split('.')[0]
}

/** Everything under /api: API_GENERAL (120/min per IP), plus the strict and admin limits above */
export const rateLimit = createMiddleware<AppEnv>(async (c, next) => {
  if (c.req.method === 'OPTIONS') return next()

  const ip = ipKey(c.req.header('cf-connecting-ip') ?? 'unknown')
  const path = c.req.path
  const strict = c.req.method === 'POST' && STRICT_PATHS.has(path)

  if (!strict) {
    if (!(await c.env.API_GENERAL.limit({ key: ip })).success) return tooMany(c.req.raw, 'API_GENERAL')
    if (c.req.method === 'GET' && STRICT_GET_PATHS.has(path)) {
      if (!(await c.env.AUTH_STRICT.limit({ key: `${ip}:${path}` })).success) return tooMany(c.req.raw, 'AUTH_STRICT')
    }
    if (isAdminPath(path)) {
      const token = sessionToken(c)
      if (!(await c.env.ADMIN.limit({ key: token ? `session:${token}` : ip })).success) return tooMany(c.req.raw, 'ADMIN')
    }
    return next()
  }
  if (!(await c.env.AUTH_STRICT.limit({ key: `${ip}:${path}` })).success) return tooMany(c.req.raw, 'AUTH_STRICT')

  // JSON only and small: Better Auth then always sees the email the per-email limit counts
  const body = await readStrictBody(c.req.raw)
  if (body instanceof Response) return body
  if (SESSION_PATHS.has(path)) {
    const token = sessionToken(c)
    if (token && !(await c.env.AUTH_EMAIL.limit({ key: `session:${token}:${path}` })).success) return tooMany(c.req.raw, 'AUTH_EMAIL (session)')
  }
  await next()
})

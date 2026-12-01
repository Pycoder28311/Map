import type { Bindings } from '../bindings'
import { getEnv } from './env'

/** Project settings derived from the validated environment. Each optional feature is null when off */
export type AppConfig = {
  appName: string
  /** The site's address, e.g. https://map.example.workers.dev (no trailing slash) */
  baseURL: string
  /** Its origin: the website allowed to send requests that change data (plus `webOrigins`) */
  origin: string
  /** True when running on localhost (http cookies allowed) */
  isDev: boolean
  /** Emails (verification, password reset, sign-in codes). Off until RESEND_API_KEY + EMAIL_FROM are set */
  email: { from: string; apiKey: string } | null
  google: { clientId: string; clientSecret: string } | null
  turnstile: { siteKey: string; secretKey: string } | null
  /** Verified users with these emails become admins when they sign in */
  adminEmails: string[]
  breachCheck: boolean
  /** The security log (auth_event + GET /api/me/events). Off by default: SECURITY_LOG in wrangler.jsonc */
  securityLog: boolean
  /** Sign-up confirms the email with a link before the first sign-in. Off by default: EMAIL_VERIFICATION (needs email) */
  emailVerification: boolean
  /** Uploads (src/routes/files.ts): on when the FILES bucket is bound in wrangler.jsonc */
  uploads: boolean
  /**
   * Where uploaded files are served (null while uploads are off): FILES_PUBLIC_URL (the bucket's own
   * domain: Cloudflare's CDN, no Worker) or this site's /api/files (the Worker, with the Cache API)
   */
  filesUrl: string | null
  /** Purging cached CRUD data in every data center. Off until CF_ZONE_ID + CF_PURGE_TOKEN are set */
  purge: { zoneId: string; token: string } | null
  /** Other origins allowed to call the API (WEB_ORIGINS): CORS, CSRF and Better Auth trust them. Empty: none */
  webOrigins: string[]
  /** Sign-in with a 6-digit code by email (EMAIL_CODES, needs email). Off by default */
  emailCodes: boolean
  /** Sessions as bearer tokens for native apps (BEARER_TOKENS). Off by default */
  bearerTokens: boolean

  // ── Map's own ───────────────────────────────────────────────────────────────────
  /** Mobile/desktop app URL scheme (e.g. "map"); undefined when there is none */
  appScheme: string | undefined
  /** Everything Better Auth may redirect to or accept requests from, besides the site and webOrigins */
  trustedOrigins: string[]
  /** Map's folder inside the shared images bucket, without slashes; '' = bucket root */
  imagesFolder: string
  /** The images bucket's public address (IMAGES_URL) */
  imagesUrl: string
  /** Every change under /api answers 503 while true (MAINTENANCE = "read-only", docs/plans/54) */
  readOnly: boolean
}

const cache = new WeakMap<object, AppConfig>()

export function getConfig(env: Bindings): AppConfig {
  const cached = cache.get(env)
  if (cached) return cached
  const e = getEnv(env)
  const url = new URL(e.BETTER_AUTH_URL)
  const isDev = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)
  const config: AppConfig = {
    appName: e.APP_NAME,
    baseURL: e.BETTER_AUTH_URL,
    origin: url.origin,
    isDev,
    // Map: EMAIL_FROM is the address only; emails come from "Map <address>" as they always have
    email: e.RESEND_API_KEY && e.EMAIL_FROM ? { from: `${e.APP_NAME} <${e.EMAIL_FROM}>`, apiKey: e.RESEND_API_KEY } : null,
    google:
      e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET
        ? { clientId: e.GOOGLE_CLIENT_ID, clientSecret: e.GOOGLE_CLIENT_SECRET }
        : null,
    turnstile:
      e.TURNSTILE_SITE_KEY && e.TURNSTILE_SECRET_KEY
        ? { siteKey: e.TURNSTILE_SITE_KEY, secretKey: e.TURNSTILE_SECRET_KEY }
        : null,
    adminEmails: e.ADMIN_EMAILS.split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
    breachCheck: e.PASSWORD_BREACH_CHECK === 'on',
    securityLog: e.SECURITY_LOG,
    emailVerification: e.EMAIL_VERIFICATION,
    uploads: env.FILES !== undefined,
    filesUrl: env.FILES === undefined ? null : (e.FILES_PUBLIC_URL ?? `${e.BETTER_AUTH_URL}/api/files`),
    purge: e.CF_ZONE_ID && e.CF_PURGE_TOKEN ? { zoneId: e.CF_ZONE_ID, token: e.CF_PURGE_TOKEN } : null,
    webOrigins: e.WEB_ORIGINS.split(',')
      .map((o) => o.trim().replace(/\/+$/, ''))
      .filter((o) => o && o !== url.origin),
    emailCodes: e.EMAIL_CODES,
    bearerTokens: e.BEARER_TOKENS,

    appScheme: e.APP_SCHEME,
    trustedOrigins: [
      ...(e.APP_SCHEME ? [`${e.APP_SCHEME}://`] : []),
      ...(isDev ? ['exp://'] : []), // Expo Go only while developing locally
    ],
    imagesFolder: (e.IMAGES_FOLDER ?? '').replace(/^\/+|\/+$/g, ''),
    imagesUrl: e.IMAGES_URL,
    readOnly: e.MAINTENANCE === 'read-only',
  }
  cache.set(env, config)
  return config
}

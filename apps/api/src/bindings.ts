// Everything the Worker receives: bindings from wrangler.jsonc, plain variables and secrets.
// Values are validated once by lib/env.ts — read them through getEnv()/getConfig(), not directly.
export type Bindings = {
  // bindings (wrangler.jsonc)
  DB: D1Database
  ASSETS: Fetcher
  FILES?: R2Bucket // uploads (src/routes/files.ts): optional, off until bound (npm run init-site -- --create-bucket)
  AUTH_STRICT: RateLimit // 5/min per IP + action: sign-in, sign-up, password and email actions
  AUTH_EMAIL: RateLimit // 5/min per email + action: the same actions, against attacks from many IPs
  API_GENERAL: RateLimit // 120/min per IP: everything else under /api
  ADMIN: RateLimit // 60/min per session: admin routes (/api/admin/*)

  // ── Map's own bindings ──────────────────────────────────────────────────────────
  BUCKET: R2Bucket // images, shared with GrowMe: Map's files live under IMAGES_FOLDER (docs/plans/50 moves them to FILES)
  BOARDS: R2Bucket // each map's board file (docs/plans/38). PRIVATE
  USER_LOOKUP: RateLimit // 20/min per user: the privacy panel's people search (GET /api/users/lookup)
  COMMENTS: RateLimit // 10/min per user: new comments below an article
  SOCIAL_WRITES: RateLimit // 30/min per user: new follows and invitations

  // variables (wrangler.jsonc "vars", or the dashboard's Variables)
  APP_NAME: string
  BETTER_AUTH_URL: string // dashboard only (kept by `wrangler deploy --keep-vars`)
  EMAIL_FROM?: string
  ADMIN_EMAILS?: string
  TURNSTILE_SITE_KEY?: string
  PASSWORD_BREACH_CHECK?: string // "off" disables the Have I Been Pwned check (local tests only)
  SECURITY_LOG?: boolean | string // true: the account's security log (auth_event) is written and shown. Default false
  EMAIL_VERIFICATION?: boolean | string // true: sign-up confirms the email with a link first (needs email). Default false
  CRUD_STATS?: string // "on" logs rows read/written per CRUD request (local development only)
  FILES_PUBLIC_URL?: string // the FILES bucket's custom domain, e.g. https://files.example.com: uploads served by the CDN
  CF_ZONE_ID?: string // the domain's Zone ID: lets cached CRUD data be purged everywhere after a change
  WEB_ORIGINS?: string // other origins allowed to call the API (CORS + CSRF), comma-separated: a native app, local development
  EMAIL_CODES?: boolean | string // true: sign-in with a 6-digit code sent by email (existing accounts only; needs email)
  BEARER_TOKENS?: boolean | string // true: a native app keeps its session as a token (Authorization: Bearer) instead of a cookie

  // ── Map's own variables ─────────────────────────────────────────────────────────
  APP_SCHEME?: string // the app's URL scheme for Better Auth redirects; empty = none
  IMAGES_URL: string // the images bucket's public domain
  IMAGES_FOLDER?: string // Map's folder in the shared images bucket
  MAINTENANCE?: string // "read-only": every change under /api answers 503 (docs/plans/54's switch-over); empty = off

  // secrets (dashboard → Variables and Secrets → type Secret; .dev.vars locally)
  BETTER_AUTH_SECRET: string
  RESEND_API_KEY?: string
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  TURNSTILE_SECRET_KEY?: string
  CF_PURGE_TOKEN?: string // Cloudflare API token with only the "Cache Purge" permission
}

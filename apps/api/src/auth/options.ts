// The ONE Better Auth configuration. Used by the Worker (auth/index.ts) and by the CLI that generates
// the auth tables (better-auth.config.ts), so the database and the code can never drift apart.
import { NAME_MAX, PASSWORD_MAX, PASSWORD_MIN, site } from '@backendformat/shared'
import { passkey } from '@better-auth/passkey'
import type { BetterAuthOptions } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from 'better-auth/api'
import { admin, bearer, captcha, emailOTP, haveIBeenPwned } from 'better-auth/plugins'
import { and, eq } from 'drizzle-orm'
import type { Db } from '../db'
import * as schema from '../db/schema'
import { resetPasswordEmail, signInCodeEmail, verifyEmailEmail } from '../emails'
import type { AppConfig } from '../lib/config'
import { sendEmail, type Email } from '../lib/email'
import { logAuthEvent, signInMethod } from './events'

/** How long a signed copy of the session is trusted without reading D1 (site.ts explains the trade-off) */
const SESSION_COOKIE_CACHE_SECONDS = site.session.cookieCacheSeconds

/** Sensitive actions need a recent sign-in (Better Auth's "fresh" session) */
const SESSION_FRESH_SECONDS = site.session.freshMinutes * 60

/**
 * Better Auth's admin plugin endpoints (user management for admins). None is part of the template:
 * roles come from ADMIN_EMAILS (or the D1 console), bans from the D1 console. All of /admin/* is
 * also refused as a prefix (isDisabledAuthPath), so a new one in a Better Auth upgrade is off too.
 */
const ADMIN_PLUGIN_PATHS = [
  '/admin/set-role',
  '/admin/get-user',
  '/admin/create-user',
  '/admin/update-user',
  '/admin/list-users',
  '/admin/list-user-sessions',
  '/admin/ban-user',
  '/admin/unban-user',
  '/admin/impersonate-user',
  '/admin/stop-impersonating',
  '/admin/revoke-user-session',
  '/admin/revoke-user-sessions',
  '/admin/remove-user',
  '/admin/set-user-password',
  '/admin/has-permission',
]

/**
 * EMAIL_CODES adds Better Auth's emailOTP plugin, which brings these too. Only sending a sign-in code
 * and signing in with it are used: codes never verify an email, reset a password or change an email.
 */
const EMAIL_CODE_UNUSED_PATHS = [
  '/email-otp/change-email',
  '/email-otp/check-verification-otp',
  '/email-otp/request-email-change',
  '/email-otp/request-password-reset',
  '/email-otp/reset-password',
  '/email-otp/verify-email',
  '/forget-password/email-otp',
]

/**
 * Better Auth endpoints this site never uses. They answer 404 (src/index.ts, before Better Auth, and
 * Better Auth's own disabledPaths). Everything Better Auth defines is either here or in the list of
 * used endpoints in test/auth-endpoints.test.ts, so an upgrade that adds an endpoint fails that test.
 */
const NEVER_USED_PATHS = [
  '/change-email', // changing the email isn't offered
  '/delete-user/callback', // deleting is confirmed with the password instead of an email
  '/update-session', // nothing in a session is the client's to change (strongAuth must never be)
  '/verify-password', // a "right password?" check: only helps guessing
  '/revoke-sessions', // revoke-other-sessions + sign-out cover it
  // Google: the site never calls Google for the user, and links Google only at sign-in (verified email)
  '/get-access-token',
  '/refresh-token',
  '/account-info',
  '/link-social',
  '/unlink-account',
  '/passkey/update-passkey', // renaming a passkey: no page for it
  '/ok', // a health check nobody calls
  // Every endpoint of Better Auth's admin plugin (ADMIN_PLUGIN_PATHS below): the plugin is kept only
  // for the user's role / ban fields and for refusing sign-in to banned users
  ...ADMIN_PLUGIN_PATHS,
  ...EMAIL_CODE_UNUSED_PATHS,
]

/** Need email (RESEND_API_KEY + EMAIL_FROM). Plus /reset-password/:token (isDisabledAuthPath) */
const EMAIL_PATHS = ['/request-password-reset', '/reset-password']

/** Need EMAIL_VERIFICATION on: the confirmation link, and sending it again */
const VERIFICATION_PATHS = ['/send-verification-email', '/verify-email']

/** Need Google (GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET). Plus /callback/:id (isDisabledAuthPath) */
const GOOGLE_PATHS = ['/sign-in/social', '/error']

/** The exact paths (after /api/auth) switched off for this configuration */
export function disabledAuthPaths(config: AppConfig): string[] {
  return [
    ...NEVER_USED_PATHS,
    ...(config.email ? [] : EMAIL_PATHS),
    ...(config.emailVerification ? [] : VERIFICATION_PATHS),
    ...(config.google ? [] : GOOGLE_PATHS),
    ...(config.emailCodes && config.email ? [] : CODE_PATHS),
  ]
}

const disabledSets = new WeakMap<AppConfig, Set<string>>()

/**
 * True when a path (after /api/auth) must answer 404 before Better Auth sees it. Covers the exact
 * paths above AND the two with a variable part, which Better Auth's disabledPaths can't match (it
 * compares exact strings): /callback/:id (only /callback/google, only with Google) and
 * /reset-password/:token (only with email). Trailing slashes are ignored, as Better Auth does.
 */
export function isDisabledAuthPath(config: AppConfig, path: string): boolean {
  let disabled = disabledSets.get(config)
  if (!disabled) disabledSets.set(config, (disabled = new Set(disabledAuthPaths(config))))
  const p = path.replace(/\/+$/, '') || '/'
  if (disabled.has(p)) return true
  if (p.startsWith('/admin/')) return true // the admin plugin's endpoints, including future ones
  if (p.startsWith('/callback/')) return !(config.google && p === '/callback/google')
  if (p.startsWith('/reset-password/')) return !config.email
  return false
}

/** The ONLY sign-in that creates a strong session (session.strongAuth): a passkey with user verification */
const PASSKEY_SIGN_IN_PATH = '/passkey/verify-authentication'

/**
 * Actions that add or remove a passkey (renaming is off: NEVER_USED_PATHS).
 * Guarded in hooks.before: an admin who has a passkey needs a passkey session; everyone else gives
 * the password (Google-only accounts: a sign-in from the last 10 minutes).
 */
const PASSKEY_CHANGE_PATHS = new Set([
  '/passkey/generate-register-options',
  '/passkey/verify-registration',
  '/passkey/delete-passkey',
])

export type AuthDeps = {
  config: AppConfig
  db: Db
  /** Runs work after the response is sent (Cloudflare's waitUntil) */
  background: (promise: Promise<unknown>) => void
  /** The per-email rate limit (AUTH_EMAIL): true while `key` is under its limit. Absent in the CLI */
  emailLimit?: (key: string) => Promise<boolean>
  /** Deletes a user's uploaded files from R2 when the account is deleted (the rows go by cascade) */
  deleteUserFiles?: (userId: string) => Promise<void>
}

/** Turnstile (when its keys are set): the website sends the token in the x-captcha-response header */
export const CAPTCHA_PATHS = [
  '/sign-up/email',
  '/sign-in/email',
  '/request-password-reset',
  '/passkey/generate-authenticate-options', // stores a challenge (3 writes) for an anonymous visitor
  '/sign-in/social', // stores Google's sign-in state (3 writes) for an anonymous visitor
  '/send-verification-email', // sends an email (EMAIL_VERIFICATION on)
  '/email-otp/send-verification-otp', // Map: sends a sign-in code by email
] as const

/** EMAIL_CODES: sending a sign-in code, and signing in with it (404 while off) */
const CODE_PATHS = ['/email-otp/send-verification-otp', '/sign-in/email-otp']

/** Actions that name an account by email: 5/min per email, against many-IP attacks */
const EMAIL_LIMITED_PATHS = new Set([
  '/sign-in/email',
  '/sign-up/email',
  '/request-password-reset',
  '/send-verification-email',
  // EMAIL_CODES: sending a code, and signing in with one (6 digits: also limited per email against guessing)
  '/email-otp/send-verification-otp',
  '/sign-in/email-otp',
])

/** A user's name as stored: trimmed, 1–60 characters */
function checkedName(name: string) {
  const trimmed = name.trim()
  if (trimmed.length === 0 || trimmed.length > NAME_MAX) {
    throw new APIError('BAD_REQUEST', { message: `The name must have 1 to ${NAME_MAX} characters` })
  }
  return trimmed
}

/** Longest profile-image address stored. Google's picture addresses are ~100 characters */
const IMAGE_MAX = 500

/**
 * A profile image is only ever a short https address (or null). Without this, update-user stores
 * whatever string it gets: megabytes per user (D1 storage, and every /api/me read returns it) or
 * `javascript:` / `data:` values the website would one day put in an <img src>.
 */
function isValidImage(image: unknown): image is string | null {
  return image === null || (typeof image === 'string' && image.length <= IMAGE_MAX && image.startsWith('https://'))
}

export function authOptions({ config, db, background, emailLimit, deleteUserFiles }: AuthDeps) {
  const emailOn = config.email !== null

  /**
   * Emails are sent in the background, so every answer takes the same time whether or not an
   * account exists (no "timing" way to discover accounts) and a slow provider never slows sign-up.
   */
  const send = (email: Email) =>
    background(
      sendEmail(config, email).catch((err) => console.error(err instanceof Error ? err.message : err)),
    )
  /** The security log: only when SECURITY_LOG is true (off by default: then nothing is read or written) */
  const log = (event: Parameters<typeof logAuthEvent>[1]) => {
    if (config.securityLog) background(logAuthEvent(db, event))
  }

  const isAdminEmail = (email: string) => config.adminEmails.includes(email.trim().toLowerCase())

  /**
   * Adding or removing a passkey. A passkey sign-in gives admin power, so:
   *  - a passkey session may always do it;
   *  - an ADMIN who already has a passkey must use a passkey session (a stolen password or cookie
   *    can't add the attacker's own passkey, nor remove the owner's);
   *  - everyone else confirms with the password (Google-only accounts: a sign-in from the last 10
   *    minutes). Adding also needs that recent sign-in (the plugin's fresh-session check).
   */
  async function guardPasskeyChange(ctx: HookCtx) {
    const session = await getSessionFromCtx(ctx, { disableCookieCache: true })
    if (!session) return // the plugin answers 401 itself
    if (ctx.path === '/passkey/verify-registration' && ctx.body?.createSession) {
      throw new APIError('BAD_REQUEST', { message: 'Sign in with the passkey to start a session' })
    }
    if (session.session.strongAuth === true) return
    const userId = session.user.id
    const [u, existing] = await Promise.all([
      db.query.user.findFirst({ where: eq(schema.user.id, userId), columns: { role: true } }),
      db.query.passkey.findFirst({ where: eq(schema.passkey.userId, userId), columns: { id: true } }),
    ])
    if (u?.role === 'admin' && existing) {
      throw new APIError('FORBIDDEN', {
        code: 'PASSKEY_SESSION_REQUIRED',
        message: 'Sign in with one of your passkeys to add or remove passkeys.',
      })
    }
    // Only the options: nothing is saved yet. The password is checked when the passkey is saved
    if (ctx.path === '/passkey/generate-register-options') return
    const credential = await db.query.account.findFirst({
      where: and(eq(schema.account.userId, userId), eq(schema.account.providerId, 'credential')),
      columns: { password: true },
    })
    if (credential?.password) {
      const password: unknown = ctx.body?.password
      const ok =
        typeof password === 'string' &&
        password.length > 0 &&
        password.length <= PASSWORD_MAX &&
        (await ctx.context.password.verify({ hash: credential.password, password }))
      if (!ok) throw new APIError('BAD_REQUEST', { code: 'INVALID_PASSWORD', message: 'Incorrect password' })
      return
    }
    if (Date.now() - new Date(session.session.createdAt).getTime() >= SESSION_FRESH_SECONDS * 1000) {
      throw new APIError('FORBIDDEN', {
        code: 'SESSION_NOT_FRESH',
        message: 'Sign in again (within the last 10 minutes) to change your passkeys.',
      })
    }
  }

  return {
    appName: config.appName,
    baseURL: config.baseURL,
    basePath: '/api/auth',
    secret: undefined, // set by auth/index.ts from the BETTER_AUTH_SECRET secret
    // WEB_ORIGINS: a native app, local development. Map: also its app scheme (lib/config.ts trustedOrigins)
    trustedOrigins: [config.origin, ...config.webOrigins, ...config.trustedOrigins],
    database: drizzleAdapter(db, { provider: 'sqlite', schema, transaction: false }),

    // Better Auth's own limiter keeps counts in memory, which isn't shared between Worker instances.
    // middleware/rate-limit.ts uses Cloudflare's rate-limit bindings instead.
    rateLimit: { enabled: false },
    disabledPaths: disabledAuthPaths(config),

    emailAndPassword: {
      enabled: true,
      // EMAIL_VERIFICATION off (default): sign-up signs in right away. On: the account signs in only
      // after the emailed link is opened, and sign-up answers the same whether the email exists or not
      requireEmailVerification: config.emailVerification,
      minPasswordLength: PASSWORD_MIN,
      maxPasswordLength: PASSWORD_MAX,
      resetPasswordTokenExpiresIn: site.account.resetLinkMinutes * 60,
      revokeSessionsOnPasswordReset: true, // a reset signs out every device
      ...(emailOn && {
        sendResetPassword: async ({ user, url }) => send({ to: user.email, ...resetPasswordEmail(config, url) }),
      }),
      onPasswordReset: async ({ user }, request) => {
        log({ userId: user.id, type: 'password_reset', ...requestInfo(request) })
        // The reset link was opened from this inbox, which proves the email belongs to the user — the
        // same proof a confirmation link gives. It lets ADMIN_EMAILS and Google linking work.
        if (!user.emailVerified) {
          await db.update(schema.user).set({ emailVerified: true }).where(eq(schema.user.id, user.id))
          log({ userId: user.id, type: 'email_verified', detail: 'reset-link', ...requestInfo(request) })
        }
      },
    },

    ...(config.emailVerification && {
      emailVerification: {
        sendOnSignUp: true,
        // Map: a new link on a refused sign-in of an unconfirmed account, as Map's sign-in page has always
        // expected (BackendFormat: false, and the page offers "send again"). Flooding is held back by the
        // per-IP and per-email limits (AUTH_STRICT, AUTH_EMAIL)
        sendOnSignIn: true,
        autoSignInAfterVerification: true, // the link signs in: no password typed again
        expiresIn: site.account.verifyLinkHours * 60 * 60,
        // the link is a signed token, not stored in D1 (0 writes until it is opened)
        sendVerificationEmail: async ({ user, url }) => send({ to: user.email, ...verifyEmailEmail(config, url) }),
        afterEmailVerification: async (user, request) =>
          log({ userId: user.id, type: 'email_verified', detail: 'link', ...requestInfo(request) }),
      },
    }),

    ...(config.google && {
      socialProviders: {
        google: {
          clientId: config.google.clientId,
          clientSecret: config.google.clientSecret,
          prompt: 'select_account' as const,
        },
      },
    }),

    account: {
      accountLinking: {
        enabled: true,
        // Only Google (verified emails) may be linked to an existing account with the same email
        trustedProviders: ['google'],
        allowDifferentEmails: false,
      },
    },

    user: {
      // Changing the email needs a confirmation email, which this site doesn't send
      changeEmail: { enabled: false },
      // Deleting needs the password (or, for Google-only accounts, a sign-in from the last 10 minutes)
      deleteUser: {
        enabled: true,
        // the uploaded files' bytes (R2): the database rows go with the account (cascade)
        beforeDelete: async (u) => {
          await deleteUserFiles?.(u.id)
        },
      },
    },

    session: {
      expiresIn: site.session.days * 24 * 60 * 60,
      updateAge: site.session.refreshHours * 60 * 60, // extended at most this often (fewer writes)
      freshAge: SESSION_FRESH_SECONDS, // sensitive actions need a sign-in from the last 10 minutes
      cookieCache: { enabled: true, maxAge: SESSION_COOKIE_CACHE_SECONDS },
      additionalFields: {
        // true only for sessions created by a passkey sign-in (databaseHooks.session.create.before).
        // input: false → no request can set it (Better Auth refuses the field); /update-session is off
        strongAuth: { type: 'boolean', required: false, defaultValue: false, input: false },
      },
    },

    advanced: {
      useSecureCookies: !config.isDev,
      // The site and the API share one origin, so 'lax' is enough and the browser itself refuses
      // to send the cookie on cross-site requests (a second layer behind middleware/csrf.ts)
      defaultCookieAttributes: { sameSite: 'lax', httpOnly: true, secure: !config.isDev },
      ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] },
      backgroundTasks: { handler: background },
    },

    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({
            data: {
              ...user,
              name: user.name.trim().slice(0, NAME_MAX) || 'User', // a long Google name must not block sign-in
              // an invalid image is dropped, not refused, so a strange Google picture never blocks sign-in
              image: user.image === undefined || isValidImage(user.image) ? user.image : null,
              ...(user.emailVerified && isAdminEmail(user.email) ? { role: 'admin' } : {}),
            },
          }),
          after: async (user, ctx) =>
            log({ userId: user.id, type: 'sign_up', detail: signInMethod(ctx?.path), ...requestInfo(ctx?.request) }),
        },
        update: {
          before: async (data) => {
            if (data.image !== undefined && !isValidImage(data.image)) {
              throw new APIError('BAD_REQUEST', {
                message: `The image must be an https:// address of at most ${IMAGE_MAX} characters`,
              })
            }
            return typeof data.name === 'string' ? { data: { ...data, name: checkedName(data.name) } } : { data }
          },
        },
      },
      session: {
        create: {
          // Decided by the endpoint that creates the session, never by the request body
          before: async (session, ctx) => ({ data: { ...session, strongAuth: ctx?.path === PASSKEY_SIGN_IN_PATH } }),
          after: async (session, ctx) => {
            log({
              userId: session.userId,
              type: 'sign_in',
              detail: signInMethod(ctx?.path),
              ip: session.ipAddress,
              userAgent: session.userAgent,
            })
            // ADMIN_EMAILS: a verified user with a listed email becomes admin (1 read, only when the list is set)
            if (config.adminEmails.length > 0) {
              const u = await db.query.user.findFirst({
                where: eq(schema.user.id, session.userId),
                columns: { email: true, emailVerified: true, role: true },
              })
              if (u && u.emailVerified && u.role !== 'admin' && isAdminEmail(u.email)) {
                await db.update(schema.user).set({ role: 'admin' }).where(eq(schema.user.id, session.userId))
              }
            }
          },
        },
      },
    },

    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Per-email limit. It runs here, AFTER the Turnstile check (the captcha plugin runs before
        // every hook), so only attempts with a solved Turnstile count. Counted earlier, an attacker
        // could lock the owner out by sending 5 attempts a minute without ever solving one.
        if (emailLimit && EMAIL_LIMITED_PATHS.has(ctx.path) && typeof ctx.body?.email === 'string') {
          // the same normalization Better Auth uses, so " Victim@X.com " and "victim@x.com" share one counter
          const email = ctx.body.email.trim().toLowerCase()
          if (!(await emailLimit(`${email}:/api/auth${ctx.path}`))) {
            throw new APIError(
              'TOO_MANY_REQUESTS',
              { code: 'TOO_MANY_REQUESTS', message: 'Too many attempts. Please wait a minute and try again.' },
              { 'Retry-After': '60' },
            )
          }
        }
        // Better Auth deletes an account WITHOUT a password when the session is under 10 minutes old
        // (freshAge). Then a stolen cookie could delete the account. Accounts that have a password
        // must always give it; Google-only accounts (no password) keep the 10-minute rule.
        if (PASSKEY_CHANGE_PATHS.has(ctx.path)) await guardPasskeyChange(ctx)

        if (ctx.path === '/delete-user' && !ctx.body?.password) {
          const session = await getSessionFromCtx(ctx)
          if (!session) return // Better Auth answers 401 itself
          const hasPassword = await db.query.account.findFirst({
            where: and(eq(schema.account.userId, session.user.id), eq(schema.account.providerId, 'credential')),
            columns: { id: true },
          })
          if (hasPassword) {
            throw new APIError('BAD_REQUEST', { message: 'Enter your password to delete the account' })
          }
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        const failed = isAPIError(ctx.context.returned)
        // Failed sign-ins go to the account's log (1 read to find it), so users see attacks on them
        if (config.securityLog && failed && ctx.path === '/sign-in/email') {
          const email = typeof ctx.body?.email === 'string' ? ctx.body.email.trim().toLowerCase() : null
          if (!email) return
          const u = await db.query.user.findFirst({ where: eq(schema.user.email, email), columns: { id: true } })
          if (u) {
            log({
              userId: u.id,
              type: 'sign_in_failed',
              detail: signInMethod(ctx.path),
              ...requestInfo(ctx.request),
            })
          }
        }
        if (!failed && ctx.path === '/change-password' && ctx.context.session) {
          log({ userId: ctx.context.session.user.id, type: 'password_changed', ...requestInfo(ctx.request) })
        }
        if (!failed && ctx.context.session) {
          const userId = ctx.context.session.user.id
          if (ctx.path === '/passkey/verify-registration') log({ userId, type: 'passkey_added', ...requestInfo(ctx.request) })
          if (ctx.path === '/passkey/delete-passkey') log({ userId, type: 'passkey_removed', ...requestInfo(ctx.request) })
        }
      }),
    },

    plugins: [
      // ONLY for user.role ("user" | "admin") and bans (a banned user can't sign in). Its endpoints
      // (/api/auth/admin/*) are all switched off: admin power is checked by isActiveAdmin instead
      admin({ defaultRole: 'user', adminRoles: ['admin'] }),
      // Passkeys (Face ID, fingerprint, Windows Hello, security keys). Bound to the site's domain
      // (rpID and origin come from BETTER_AUTH_URL). user verification required: the device always
      // asks for the biometric/PIN, so a passkey sign-in is two factors (the device + the person)
      passkey({
        rpName: config.appName,
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      }),
      // rejects passwords found in known data leaks (only 5 characters of the SHA-1 hash leave the Worker)
      haveIBeenPwned({ enabled: config.breachCheck }),
      // Cloudflare Turnstile on the actions bots abuse (only when its keys are set): everything that
      // checks a password, sends an email, or writes to D1 before anyone is signed in (the passkey
      // challenge, Google's sign-in state)
      // EMAIL_CODES: a 6-digit code by email signs in an EXISTING account (never a sign-up)
      ...(config.emailCodes && emailOn
        ? [
            emailOTP({
              otpLength: 6,
              expiresIn: 10 * 60,
              disableSignUp: true,
              sendVerificationOTP: async ({ email, otp, type }) => {
                if (type === 'sign-in') send({ to: email, ...signInCodeEmail(config, otp) })
              },
            }),
          ]
        : []),
      // BEARER_TOKENS: a native app keeps its session as a token (Authorization: Bearer), not a cookie;
      // sign-in answers carry it in `set-auth-token`, readable only by WEB_ORIGINS (CORS, src/index.ts)
      ...(config.bearerTokens ? [bearer()] : []),
      ...(config.turnstile
        ? [
            captcha({
              provider: 'cloudflare-turnstile',
              secretKey: config.turnstile.secretKey,
              // EMAIL_CODES: sending a code is checked too (it sends an email to whoever is typed)
              endpoints: [...CAPTCHA_PATHS, ...(config.emailCodes && emailOn ? ['/email-otp/send-verification-otp'] : [])],
            }),
          ]
        : []),
    ],
  } satisfies BetterAuthOptions
}

/** The context Better Auth gives a hooks.before/after middleware */
type HookCtx = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0]

/** IP (from Cloudflare) and user agent of a request, for the security log */
function requestInfo(request: Request | undefined) {
  return {
    ip: request?.headers.get('cf-connecting-ip') ?? null,
    userAgent: request?.headers.get('user-agent') ?? null,
  }
}
